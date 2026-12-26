# Hermes DeepSeek Cost

A status-bar chip for [Hermes Agent](https://hermes-agent.nousresearch.com/docs) Desktop: what the running
session is costing you on DeepSeek, which tariff window is active, and how much is left on the account.

![The chip in the status bar — a real screenshot, not a mock-up](docs/chip.png)

```bash
hermes plugins install dmrn210/hermes-deepseek-cost
```

The chip itself stays tiny — one number, the estimated price of the running session. Hover it and you get one
line with everything else, in the app's language:

```
сессия ≈¥0,571 • непик • баланс ¥39,14        ← a CNY-billed account
session ≈$0.086 • off-peak • balance $5.89     ← a USD-billed account
```

Everything is shown in the currency of the wallet DeepSeek reports — yuan for a CNY-billed account,
dollars for a USD-billed one — and each comes from its own column of the official price list. No
conversion between the two.

The rouble figure is opt-in: tick **show in roubles** in **Settings ▸ Plugins ▸ DeepSeek Cost** and the
balance gains `≈ 523₽` (for either wallet) — off by default, because a yuan or dollar account does not
need it. Rates are settings, nothing in the code needs touching, and no restart is required.

> Renamed from `deepseek-quota` in 1.2.0: the chip shows spend and balance, not a quota. GitHub redirects
> the old URL, but the plugin **id** changed — reinstall once (`hermes plugins uninstall deepseek-quota`,
> then the install command above).

## What it does

- **Session spend, from the session's start.** Priced from the session's own stored token row (missed input, cache reads, output) against the official DeepSeek price list — so it covers the whole session, and does not restart when Hermes rebuilds its runtime for a fresh prompt cache.
- **The right price window.** DeepSeek halves its prices off-peak; the chip knows the rule (peak 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday) and prices accordingly. Weekends are off-peak all day. The subtitle tells you which window you are in.
- **Account balance.** A small local backend calls `GET https://api.deepseek.com/user/balance`; the chip shows the remaining balance in the wallet's own currency — yuan or dollars, whichever DeepSeek reports. Below ¥30 / $5 the chip turns amber. An optional rouble figure sits next to it when the setting is on.
- **Refuses to guess.** On any model that is not DeepSeek the price is hidden (`≈—`) — a session on another provider must not be billed at DeepSeek rates. The balance stays, because it belongs to the account, not the model.
- **Follows the app language.** English and Russian are bundled and switch with the app's own language setting.

It does **not** talk to DeepSeek from the renderer: the API key stays inside the Hermes gateway process, the desktop half only receives parsed numbers.

## Install

The command at the top of this page is the whole thing: the repo is a Hermes unified package — `plugin.yaml` manifest,
`desktop/plugin.js` desktop half, `dashboard/` balance backend — so the installer recognises it,
clones it into
`<HERMES_HOME>/plugins/deepseek-cost`, enables it and Hermes publishes the desktop half into
`<HERMES_HOME>/desktop-plugins/deepseek-cost`. Restart Hermes once afterwards, because the Python
backend is mounted at startup.

No plugin installer, or offline? Unpack the zip and run `install.ps1` (Windows) or `install.sh`
(macOS/Linux) from the unpacked folder, then add `deepseek-cost` to `plugins.enabled` yourself.
Full steps and troubleshooting: [INSTALL.md](INSTALL.md).

## Configure

The exchange rates are **settings**, not code: open **Settings ▸ Plugins ▸ DeepSeek Cost** in the
app (the form comes from the plugin's `config_schema`), or run `hermes plugins config
deepseek-cost` in a terminal. Changes apply on the next balance refresh — no restart, no file
editing. The constants in `desktop/plugin.js` are only the defaults used when no setting is set.

The rest lives in `<HERMES_HOME>/plugins/deepseek-cost/desktop/plugin.js` and hot-reloads on save — no restart:

| what | where | default |
|---|---|---|
| roubles per yuan | setting `rate_rub_per_cny` | 13.3657 |
| roubles per dollar | setting `rate_rub_per_usd` | 88.87 |
| show the rouble figure next to the balance | setting `convert_to_rub` | off |
| flash prices, per 1M tokens (cache / miss / output) | `const FLASH` | ¥ 0.02 / 1 / 4 off-peak, 0.04 / 2 / 8 peak; $ 0.003 / 0.15 / 0.6 and 0.006 / 0.3 / 1.2 |
| pro prices | `const PRO` | ¥ 0.15 / 4.4 / 13.2 and 0.29 / 8.8 / 26.4; $ 0.022 / 0.66 / 1.98 and 0.044 / 1.32 / 3.96 |
| amber "low balance" floor | `AMBER_FLOOR` | ¥30 / $5 |
| peak windows, minutes UTC | `PEAK_UTC_WINDOWS` | `[60, 240]`, `[360, 600]` |

The balance poll interval is `_TTL_S` in `dashboard/plugin_api.py` inside the package (45 s, cached server-side); changing that file needs a restart.

The API key is read only through Hermes' own profile secret scope (`agent.secret_scope.get_secret`), so a running gateway never shows one profile's balance with another profile's key. Swap the key and the balance follows the new account on the next refresh; with no key the chip says `balance — (key not set)`.

## How it compares

If you want history rather than a live price, there is a fuller neighbour:
[`deepseek-meter`](https://github.com/samieshmil-blip/hermes-deepseek-meter) (MIT, in the Hermes
plugin catalog). It shows the balance, the context-window load and token/cost totals for today,
the last 7 days and all time, split per model, with a click-through panel and eight languages.

This plugin deliberately stays smaller, and differs in one substantive way: **it prices the
session itself**, from the token counts and the official DeepSeek rate, and it knows the peak /
off-peak window — the same tokens cost twice as much at peak. `deepseek-meter` reports the cost
Hermes estimates in USD, which is a flat rate and does not change with the time of day.

So: history, aggregates and per-model breakdown → `deepseek-meter`. One number that tells you what
this session is costing *right now*, at the price actually in effect → this plugin. Two chips can
live side by side if you want both; they read the same balance endpoint independently.

## Disclosure

What this plugin touches, in full:

- **Network:** exactly one outbound call — `GET https://api.deepseek.com/user/balance` with the
  bearer token. Nothing else leaves the machine, and there is no telemetry.
- **Local reads:** the spend comes from the session's own row in `state.db` — `input_tokens`,
  `output_tokens`, `cache_read_tokens`, `model` — through a read-only SQLite handle: one row
  per query, token counts only, no message text. It is read server-side; the renderer receives numbers.
- **Credentials:** the key is read through Hermes' own profile-scoped route
  (`agent.secret_scope.get_secret("DEEPSEEK_API_KEY")`) and nowhere else — no `.env` parsing, no
  other file lookup. If the request has no profile scope bound, or the key is absent, the chip
  reports `key not set` instead of guessing. The key is never returned to the renderer, never
  logged and never stored by the plugin.
- **Writes:** none. The plugin registers a status-bar element and keeps nothing on disk.

## Honest limits

- This is an **estimate from token counts**, not an invoice: small drift against the DeepSeek console is normal, mostly because the prices come from the public price page (yuan or dollar column, whichever your wallet is billed in) rather than from your bill.
- **PRC public holidays** are not modelled: on those days the vendor charges off-peak prices while the chip may still think it is peak.
- A session that starts inside one window and runs into the next is priced entirely by the window it is in when rendered.
- The rouble figure is a fixed rate you set, not a live quote: it answers "what did that cost me", not "what does the exchange rate say today". It is off by default.
- If you keep several DeepSeek keys in a credential pool, the chip reads the one key the secret scope resolves for the active profile; it does not rotate through the pool. The balance cache is per account, so switching profile or key shows the new account immediately.
- The balance is per **account**, not per key: two machines with two keys on the same account show the same number and spend from the same wallet.
- Built against Hermes Agent v0.23.4's plugin API. That API is young; a future release may need a fix here.

## Layout

```
plugin.yaml                agent manifest: version, license, requires_hermes, requires_env
desktop/plugin.js          the chip (no build step, plain ESM + jsx)
dashboard/plugin_api.py    GET /spend (session row) · GET /balance → api.deepseek.com/user/balance
dashboard/manifest.json    dashboard plugin manifest
docs/chip.png         what the chip looks like in the status bar
```

Hermes installs the package into `<HERMES_HOME>/plugins/deepseek-cost` and copies its `desktop/`
folder into `<HERMES_HOME>/desktop-plugins/deepseek-cost`, which is where the app loads desktop
plugins from.

## License

MIT — see [LICENSE](LICENSE). Use it, copy it, change it; keep the copyright notice.
