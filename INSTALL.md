# Installing deepseek-quota

The repository is one Hermes **unified package**: `plugin.json` (the manifest), `plugin.js` (the
desktop status-bar half) and `dashboard/plugin_api.py` (the balance backend). Hermes can install
it straight from GitHub.

`<HERMES_HOME>` below is `%LOCALAPPDATA%\hermes` on Windows and `~/.hermes` on macOS/Linux.

## The short way

```bash
hermes plugins install dmrn210/hermes-deepseek-quota
```

The installer clones the repo into `<HERMES_HOME>/plugins/deepseek-quota`, enables the plugin, and
Hermes publishes the desktop half into `<HERMES_HOME>/desktop-plugins/deepseek-quota` on the next
start. Restart Hermes afterwards — the Python backend is mounted at startup.

If you would rather review before enabling:

```bash
hermes plugins install dmrn210/hermes-deepseek-quota --no-enable   # install disabled
hermes plugins enable deepseek-quota                               # turn it on later
```

Updates and removal use the same door: `hermes plugins update deepseek-quota`,
`hermes plugins remove deepseek-quota`.

## The manual way (offline, or no plugin installer)

Unpack `deepseek-quota-1.0.zip` as the package folder:

```bash
cp -r deepseek-quota-1.0 "$HERMES_HOME/plugins/deepseek-quota"
```

Then either restart Hermes twice — the desktop half is published on the first start — or copy it
yourself right away:

```bash
mkdir -p "$HERMES_HOME/desktop-plugins/deepseek-quota"
cp deepseek-quota-1.0/plugin.js "$HERMES_HOME/desktop-plugins/deepseek-quota/"
```

And make sure the plugin is listed in `plugins.enabled` (the installer does this, a manual copy
does not):

```bash
hermes config get plugins.enabled
hermes config set plugins.enabled '[...existing...,"deepseek-quota"]'
```

On Windows the copies can be made with `install.ps1` from the unpacked folder, on macOS/Linux with
`install.sh`. Both scripts only copy files and print the remaining step — they never touch config.

## Make sure the key is there

`DEEPSEEK_API_KEY` must be readable by Hermes — normally in `<HERMES_HOME>/.env`, the same key the
app itself uses. Nothing else is needed: the backend picks the key up on the next balance refresh.

## Checking it works

```bash
node --check <HERMES_HOME>/plugins/deepseek-quota/plugin.js   # syntax of the desktop half
grep deepseek-quota <HERMES_HOME>/logs/desktop.log            # what did the plugin log?
hermes plugins list                                           # installed and enabled?
```

Expected behaviour by situation:

| what you see | meaning |
|---|---|
| `≈¥1,066` | everything works; the number is this session's estimated spend |
| `≈—` with "not DeepSeek" | the session runs on another model — by design, no DeepSeek price is invented |
| `balance —` | no key, an expired key, or DeepSeek is unreachable; the reason follows in brackets |
| no chip at all | the plugin is not enabled, the desktop half was never published, or the build predates dashboard plugins — check `logs/desktop.log` |

The chip appears in the status bar. If it does not, right-click the status bar and tick
**DeepSeek spend** (Russian: **Расход DeepSeek**) — the same entry hides it again.

## Tuning

**The exchange rate is a setting.** In the app: *Settings ▸ Plugins ▸ DeepSeek Quota*, fields
`rate_rub_per_cny` and `rate_usd_per_cny`. In a terminal: `hermes plugins config deepseek-quota`.
No restart and no file editing; the chip re-reads the rate with the next balance refresh.

Prices and the peak windows live in `<HERMES_HOME>/plugins/deepseek-quota/desktop/plugin.js` and
hot-reload on save:

- `const FLASH` / `const PRO` — prices in ¥ per 1M tokens: cache hit / cache miss / output, for
  off-peak and peak.
- `PEAK_UTC_WINDOWS` — peak windows in minutes UTC.

`<HERMES_HOME>/plugins/deepseek-quota/dashboard/plugin_api.py`, restart needed:

- `_TTL_S = 45.0` — how long a fetched balance is cached.

Edits inside an installed package are overwritten by `hermes plugins update`; for a permanent
change, fork the repo, edit your fork and install from that.
