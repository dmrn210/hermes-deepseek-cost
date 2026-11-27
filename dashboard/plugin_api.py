"""DeepSeek quota — backend for the desktop status-bar chip.

Mounted at ``/api/plugins/deepseek-quota/`` by the dashboard plugin system.

One read-only endpoint: ``GET /balance`` returns the account's remaining balance
from ``https://api.deepseek.com/user/balance`` (the same call the DeepSeek
console makes). The API key is resolved through Hermes' own secret scope, so it
never leaves this process — the desktop half only sees parsed numbers.

The answer is cached for ``_TTL_S`` seconds: the chip polls, and the vendor
endpoint has no reason to be hit more than once a minute.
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

    Order matters: the profile ``.env`` file first (its reader is memoised on the
    file's exact bytes, so a key swapped in the file is seen on the next refresh
    without restarting the gateway), then the profile secret scope — the door that
    also covers credentials injected by the OS/systemd with no ``.env`` on disk.
    Neither path ever hands the key to the renderer.
    """
    try:
        from hermes_cli.config import load_env

        value = (load_env() or {}).get("DEEPSEEK_API_KEY") or None
        if value:
            return value
    except Exception:
        pass
    try:
        from agent.secret_scope import get_secret

        return get_secret("DEEPSEEK_API_KEY") or None
    except Exception:
        return None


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

    key = _key()
    if not key:
        return {"ok": False, "error": "DEEPSEEK_API_KEY не задан"}

    try:
        with httpx.Client(timeout=_TIMEOUT_S) as client:
            resp = client.get(_URL, headers={"Authorization": f"Bearer {key}"})
        if resp.status_code != 200:
            return {"ok": False, "error": f"HTTP {resp.status_code}"}
        payload = _parse(resp.json())
    except Exception as exc:  # network, JSON, vendor shape — all one "no data" state
        return {"ok": False, "error": type(exc).__name__}

    payload["at"] = int(now)
    _cache.update(at=now, payload=payload)
    return payload
