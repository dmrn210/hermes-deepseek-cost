# Installing deepseek-quota

Four things have to line up: the two plugin folders, the `plugins.enabled` list, a DeepSeek
key, and a Hermes build with the dashboard-plugin system (v0.23.x and newer).

`<HERMES_HOME>` below is `%LOCALAPPDATA%\hermes` on Windows and `~/.hermes` on macOS/Linux.

## 1. Copy the two halves

| from this repo | to |
|---|---|
| `desktop-plugins/deepseek-quota` | `<HERMES_HOME>/desktop-plugins/deepseek-quota` |
| `plugins/deepseek-quota` | `<HERMES_HOME>/plugins/deepseek-quota` |

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

macOS / Linux:

```bash
sh ./install.sh
```

Both scripts only copy files. Neither touches your config.

## 2. Enable the plugin

The dashboard plugin system only mounts what is listed in `plugins.enabled`. Keep whatever is
already there and append `deepseek-quota`:

```bash
hermes config get plugins.enabled
hermes config set plugins.enabled '["advanced-delegation","costory","deepseek-quota"]'
```

If the list was empty, `'["deepseek-quota"]'` is enough.

## 3. Make sure the key is there

`DEEPSEEK_API_KEY` must be readable by Hermes — normally in `<HERMES_HOME>/.env`, the same key
the app itself uses. No extra configuration beyond that: the backend picks the key up on the
next balance refresh.

## 4. Restart Hermes

The Python backend is mounted at startup, so a restart is required the first time. The chip is
hot from then on: editing `plugin.js` reloads it, no restart.

The chip shows up in the status bar. If it does not, right-click the status bar and tick
**DeepSeek spend** (in Russian: **Расход DeepSeek**) — that entry is also how you hide it again.

## Checking it works

```bash
# syntax of the desktop half
node --check desktop-plugins/deepseek-quota/plugin.js

# what did the plugin log?
grep deepseek-quota <HERMES_HOME>/logs/desktop.log
```

Expected behaviour by situation:

| what you see | meaning |
|---|---|
| `≈¥1,066` | everything works; the number is this session's estimated spend |
| `≈—` with "not DeepSeek" | the session runs on another model — by design, no DeepSeek price is invented |
| `balance —` | no key, an expired key, or DeepSeek is unreachable; the reason follows in brackets |
| no chip at all | `plugins.enabled` is missing `deepseek-quota`, the folders landed in the wrong place, or the build predates dashboard plugins — check `logs/desktop.log` |

## Tuning

`desktop-plugins/deepseek-quota/plugin.js`, no restart needed:

- `const RUB_PER_CNY = rate(\`13,3657\`)` — your roubles-per-yuan rate; comma or dot.
- `const FLASH` / `const PRO` — prices in ¥ per 1M tokens: cache hit / cache miss / output, for
  off-peak and peak.
- `PEAK_UTC_WINDOWS` — peak windows in minutes UTC.

`plugins/deepseek-quota/dashboard/plugin_api.py`, restart needed:

- `_TTL_S = 45.0` — how long a fetched balance is cached.

## Uninstalling

Remove `deepseek-quota` from `plugins.enabled`, then delete the two folders. Nothing else was
written outside them.
