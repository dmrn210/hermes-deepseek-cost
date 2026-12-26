"""DeepSeek quota — backend for the desktop status-bar chip.

Mounted at ``/api/plugins/deepseek-cost/`` by the dashboard plugin system.

Two read-only endpoints. ``GET /balance`` returns the account's remaining balance
from ``https://api.deepseek.com/user/balance`` (the same call the DeepSeek
console makes). The API key is resolved through Hermes' own secret scope, so it
never leaves this process — the desktop half only sees parsed numbers.

The answer is cached for ``_TTL_S`` seconds per account: the chip polls, and the
vendor endpoint has no reason to be hit more than once a minute. The cache entry is
keyed by the resolved key itself, so switching profile or key never serves the
previous account's numbers.

The same payload carries the exchange rates the chip converts the balance with.
They come from the plugin's own settings (``plugins.entries.deepseek-cost.settings``,
edited with ``hermes plugins config deepseek-cost``), so changing the rate is a
setting, not a code edit — and the numbers stay out of the renderer's source.
"""

from __future__ import annotations

import hashlib
import sqlite3
import time
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter

router = APIRouter()

_URL = "https://api.deepseek.com/user/balance"
_TTL_S = 45.0
_TIMEOUT_S = 12.0

#: Account hash -> {"at": wall clock of the last good read, "payload": dict}. One entry per key,
#: bounded: a rotation or a profile switch adds a row instead of overwriting another account's.
_cache: dict[str, dict[str, Any]] = {}

#: How many accounts' answers to keep. Two profiles and one rotation is the realistic ceiling.
_CACHE_ACCOUNTS = 4


def _account(key: str) -> str:
    """A stable, non-reversible name for the account behind a key."""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def _key() -> str | None:
    """The active profile's DeepSeek key, read only through Hermes' secret scope.

    ``get_secret`` is the one route that honours the bound profile, so no other account's
    credential can be picked up here. It deliberately raises ``UnscopedSecretError`` when a
    request arrives with no profile scope bound under multiplexing: that is not an error to
    swallow and work around by reading a ``.env`` file (which could belong to a different
    profile) — it is the same state as a missing key, and the chip already renders it.
    """
    try:
        from agent.secret_scope import UnscopedSecretError, get_secret
    except ImportError:  # not running inside Hermes; the chip shows "key not set"
        return None
    try:
        return (get_secret("DEEPSEEK_API_KEY") or "").strip() or None
    except UnscopedSecretError:
        return None


#: Fallbacks when the settings are empty: a code edit is not required to change them.
_DEFAULT_RATES = {"rub_per_cny": 13.3657, "rub_per_usd": 88.87}


def _rate(value: Any, fallback: float) -> float:
    """A positive number from the settings, else the fallback — junk never breaks the chip."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    return number if number > 0 else fallback


def _flag(value: Any) -> bool:
    """A checkbox from the settings: a bool, or its string spelling from the CLI."""
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _rates() -> dict[str, Any]:
    """Rates and the ruble switch from ``plugins.entries.deepseek-cost.settings`` (read-only).

    Two rates because two wallets exist: a yuan account and a dollar account. Both are roubles per
    unit, so the checkbox that shows an approximate rouble figure needs nothing else. Before 1.4 the
    only dollar setting was "dollars per yuan"; a value left over from then is turned into roubles
    per dollar so an existing install does not lose it.
    """
    settings: dict[str, Any] = {}
    try:
        from hermes_cli.config import load_config

        entries = ((load_config() or {}).get("plugins") or {}).get("entries") or {}
        entry = entries.get("deepseek-cost") or {}
        if isinstance(entry, dict):
            found = entry.get("settings")
            settings = found if isinstance(found, dict) else {}
    except Exception:
        settings = {}

    rub_per_cny = _rate(settings.get("rate_rub_per_cny"), _DEFAULT_RATES["rub_per_cny"])
    rub_per_usd = _rate(settings.get("rate_rub_per_usd"), 0.0)
    if rub_per_usd <= 0:
        usd_per_cny = _rate(settings.get("rate_usd_per_cny"), 0.0)
        rub_per_usd = rub_per_cny / usd_per_cny if usd_per_cny > 0 else _DEFAULT_RATES["rub_per_usd"]
    return {
        "rub_per_cny": rub_per_cny,
        "rub_per_usd": rub_per_usd,
        "to_rub": _flag(settings.get("convert_to_rub")),
    }


def _parse(data: dict) -> dict:
    infos = {}
    for row in data.get("balance_infos") or []:
        if not isinstance(row, dict):
            continue
        currency = str(row.get("currency") or "").upper()
        try:
            infos[currency] = float(row.get("total_balance") or 0)
        except (TypeError, ValueError):
            continue
    return {
        "ok": True,
        "available": bool(data.get("is_available")),
        "cny": infos.get("CNY"),
        "usd": infos.get("USD"),
    }


def _session_row(sid: str) -> dict | None:
    """Token totals of one session, straight from Hermes' own session row.

    The numbers the desktop paints live (``agent.session_input_tokens`` and friends) belong to the
    current agent runtime and start again from zero whenever Hermes builds a fresh one — which is what
    happens when the prompt cache is rebuilt. The stored row does not: it accumulates for the life of
    the session, so pricing it is the cost from the session's start, not from the last re-warm.

    Read-only, one row, token counts only: no message text is touched.
    """
    sid = (sid or "").strip()
    if not sid:
        return None
    try:
        from hermes_cli.config import get_hermes_home

        db = Path(get_hermes_home()) / "state.db"
    except Exception:
        return None
    if not db.exists():
        return None
    # The desktop's runtime id and the stored row's id differ only for some surfaces (messaging,
    # cron, tiles), so both spellings are tried before giving up.
    candidates = [sid]
    if sid.startswith("local-"):
        candidates.append(sid[len("local-"):])
    else:
        candidates.append(f"local-{sid}")
    try:
        con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=2.0)
        try:
            row = None
            for candidate in candidates:
                row = con.execute(
                    "select model, input_tokens, output_tokens, cache_read_tokens from sessions where id = ? limit 1",
                    (candidate,),
                ).fetchone()
                if row:
                    break
        finally:
            con.close()
    except sqlite3.Error:
        return None
    if not row:
        return None
    model, missed, out, cached = row
    return {
        "model": model or "",
        "input": int(missed or 0),
        "output": int(out or 0),
        "cached": int(cached or 0),
    }


@router.get("/spend")
def spend(session: str = "") -> dict:
    """Session totals since the session's start, for the chip to price. Never raises."""
    row = _session_row(session)
    if row is None:
        return {"ok": False, "error": "session unknown"}
    return {"ok": True, **row}


@router.get("/balance")
def balance() -> dict:
    """Remaining balance. Never raises: the chip's own error state is the fallback."""
    rates = _rates()
    key = _key()
    if not key:
        return {"ok": False, "error": "key not set", "rates": rates}

    now = time.time()
    account = _account(key)
    entry = _cache.get(account)
    if entry and now - float(entry.get("at") or 0) < _TTL_S:
        return {**entry["payload"], "cached": True, "rates": rates}

    try:
        with httpx.Client(timeout=_TIMEOUT_S) as client:
            resp = client.get(_URL, headers={"Authorization": f"Bearer {key}"})
        if resp.status_code != 200:
            return {"ok": False, "error": f"HTTP {resp.status_code}", "rates": rates}
        payload = _parse(resp.json())
    except Exception as exc:  # network, JSON, vendor shape — all one "no data" state
        return {"ok": False, "error": type(exc).__name__, "rates": rates}

    payload["rates"] = rates
    payload["at"] = int(now)
    _cache[account] = {"at": now, "payload": payload}
    while len(_cache) > _CACHE_ACCOUNTS:  # oldest first; dicts keep insertion order
        _cache.pop(next(iter(_cache)))
    return payload
