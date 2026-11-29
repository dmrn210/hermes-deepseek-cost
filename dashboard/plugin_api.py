"""DeepSeek quota — backend for the desktop status-bar chip.

Mounted at ``/api/plugins/deepseek-quota/`` by the dashboard plugin system.

One read-only endpoint: ``GET /balance`` returns the account's remaining balance
from ``https://api.deepseek.com/user/balance`` (the same call the DeepSeek
console makes). The API key is resolved through Hermes' own secret scope, so it
never leaves this process — the desktop half only sees parsed numbers.

The answer is cached for ``_TTL_S`` seconds: the chip polls, and the vendor
endpoint has no reason to be hit more than once a minute.

The same payload carries the exchange rates the chip converts the balance with.
They come from the plugin's own settings (``plugins.entries.deepseek-quota.settings``,
edited with ``hermes plugins config deepseek-quota``), so changing the rate is a
setting, not a code edit — and the numbers stay out of the renderer's source.
"""

from __future__ import annotations

import time
from typing import Any

import httpx
from fastapi import APIRouter

router = APIRouter()

_URL = "https://api.deepseek.com/user/balance"
_TTL_S = 45.0
_TIMEOUT_S = 12.0

# {"at": monotonic-ish wall clock of the last good read, "payload": dict}
_cache: dict[str, Any] = {"at": 0.0, "payload": None}


def _key() -> str | None:
    """The DeepSeek key of the active profile, or None when it is not configured.

    The secret scope comes first: that is Hermes' own route, it honours the active profile and
    keeps the key out of any file the plugin would have to parse. The profile ``.env`` is read only
    as a fallback, for a host started without exporting credentials into the process env.

    Neither path hands the key to the renderer.
    """
    try:
        from agent.secret_scope import get_secret

        value = get_secret("DEEPSEEK_API_KEY") or None
        if value:
            return value
    except Exception:
        pass
    try:
        from hermes_cli.config import load_env

        return (load_env() or {}).get("DEEPSEEK_API_KEY") or None
    except Exception:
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
    """The exchange rates from ``plugins.entries.deepseek-quota.settings`` (read-only)."""
    settings: dict[str, Any] = {}
    try:
        from hermes_cli.config import load_config

        entries = ((load_config() or {}).get("plugins") or {}).get("entries") or {}
        entry = entries.get("deepseek-quota") or {}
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
    now = time.time()
    cached = _cache.get("payload")
    if cached and now - float(_cache.get("at") or 0) < _TTL_S:
        return {**cached, "cached": True}

    rates = _rates()
    key = _key()
    if not key:
        return {"ok": False, "error": "DEEPSEEK_API_KEY не задан", "rates": rates}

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
    _cache.update(at=now, payload=payload)
    return payload
