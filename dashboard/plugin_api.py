"""DeepSeek quota — backend for the desktop status-bar chip.

Mounted at ``/api/plugins/deepseek-cost/`` by the dashboard plugin system.

One read-only endpoint: ``GET /balance`` returns the account's remaining balance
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
import time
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
_DEFAULT_RATES = {"rub": 13.3657, "usd": 0.1504}


def _rate(value: Any, fallback: float) -> float:
    """A positive number from the settings, else the fallback — junk never breaks the chip."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    return number if number > 0 else fallback


def _rates() -> dict[str, float]:
    """The exchange rates from ``plugins.entries.deepseek-cost.settings`` (read-only)."""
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
    return {
        "rub": _rate(settings.get("rate_rub_per_cny"), _DEFAULT_RATES["rub"]),
        "usd": _rate(settings.get("rate_usd_per_cny"), _DEFAULT_RATES["usd"]),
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
