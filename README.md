# Hermes DeepSeek Quota

A status-bar chip for [Hermes Agent](https://hermes-agent.nousresearch.com/docs) Desktop that shows what the current session is costing you on DeepSeek, which tariff window is active, and how much is left on the account.

![The chip in the status bar](docs/statusbar.png)

The chip itself stays tiny — one number, the estimated price of the running session:

```
≈¥1,066
```

Hover it and you get one line with everything else:

```
сессия ≈¥1,066 • непик, полцены • баланс ¥39,14 • ≈ 523₽
session ≈¥1.066 • off-peak, half price • balance ¥39.14 • ≈ 523 ₽
```

## What it does

- **Session spend, live.** Computed from the session's own token usage (`input`, `output`, `cache_hit_pct`) against the official DeepSeek price list. It recomputes on every render, so it grows while the model works.
- **The right price window.** DeepSeek halves its prices off-peak; the chip knows the rule (peak 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday) and prices accordingly. Weekends are off-peak all day. The subtitle tells you which window you are in.
- **Account balance.** A small local backend calls `GET https://api.deepseek.com/user/balance`; the chip shows the remaining yuan and a rough rouble equivalent. Below ¥5 the chip turns amber.
- **Refuses to guess.** On any model that is not DeepSeek the price is hidden (`≈—`) — a session on another provider must not be billed at DeepSeek rates. The balance stays, because it belongs to the account, not the model.
- **Follows the app language.** English and Russian are bundled and switch with the app's own language setting.

It does **not** talk to DeepSeek from the renderer: the API key stays inside the Hermes gateway process, the desktop half only receives parsed numbers.

## Install

Two folders and one config line. Full steps, including troubleshooting, are in [INSTALL.md](INSTALL.md).

```bash
# 1. copy the two halves into your Hermes home (~/.hermes or %LOCALAPPDATA%\hermes)
cp -r desktop-plugins/deepseek-quota "$HERMES_HOME/desktop-plugins/"
cp -r plugins/deepseek-quota "$HERMES_HOME/plugins/"

# 2. enable the plugin, keeping whatever is already enabled
hermes config get plugins.enabled
hermes config set plugins.enabled '[...existing...,"deepseek-quota"]'
```

Restart Hermes. The chip appears in the status bar; if it does not, right-click the status bar and tick **DeepSeek spend**.

On Windows the copy can be done with `install.ps1` from the folder you unpacked:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

## Configure

Everything lives in `desktop-plugins/deepseek-quota/plugin.js` and hot-reloads on save — no restart:

| what | where | default |
|---|---|---|
| roubles per yuan | `const RUB_PER_CNY = rate(\`13,3657\`)` | 13.3657 — a comma or a dot both parse |
| flash prices, ¥ per 1M tokens (cache / miss / output) | `const FLASH` | off-peak 0.02 / 1 / 4, peak 0.04 / 2 / 8 |
| pro prices | `const PRO` | off-peak 0.15 / 4.4 / 13.2, peak 0.29 / 8.8 / 26.4 |
| peak windows, minutes UTC | `PEAK_UTC_WINDOWS` | `[60, 240]`, `[360, 600]` |

The balance poll interval is `_TTL_S` in `plugins/deepseek-quota/dashboard/plugin_api.py` (45 s, cached server-side); changing that file needs a restart.

The API key is taken from `DEEPSEEK_API_KEY` in the profile's `.env`, falling back to the profile secret scope. Swap the key and the balance follows the new account on the next refresh.

## Honest limits

- This is an **estimate from token counts**, not an invoice. Cached-token accounting is reconstructed from the reported hit rate, so expect small drift against the DeepSeek console.
- **PRC public holidays** are not modelled: on those days the vendor charges off-peak prices while the chip may still think it is peak.
- A session that starts inside one window and runs into the next is priced entirely by the window it is in when rendered.
- If you keep several DeepSeek keys in a credential pool, the chip reads the one key in `.env`; it does not rotate through the pool.
- The balance is per **account**, not per key: two machines with two keys on the same account show the same number and spend from the same wallet.
- Built against Hermes Agent v0.23.4's plugin API. That API is young; a future release may need a fix here.

## Layout

```
desktop-plugins/deepseek-quota/plugin.js        the chip (no build step, plain ESM + jsx)
plugins/deepseek-quota/dashboard/plugin_api.py  GET /balance → api.deepseek.com/user/balance
plugins/deepseek-quota/dashboard/manifest.json  dashboard plugin manifest
```

## License

MIT — see [LICENSE](LICENSE). Use it, copy it, change it; keep the copyright notice.
