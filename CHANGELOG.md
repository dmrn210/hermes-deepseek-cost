# Changelog

## 1.4.0 — 2026-12-26

A dollar-billed wallet shows a balance, and every account is priced in its own currency.

- `api.deepseek.com/user/balance` answers a USD wallet with `usd` and no `cny`; the chip read only
  `cny` and printed `balance —`. Reported and first fixed by Emerson Pellis (Bsector) in dmrn210/hermes-deepseek-cost#1.
- The wallet currency decides everything. Yuan account → yuan prices and a yuan balance; dollar
  account → the dollar column of the official price list and a dollar balance. No conversion between
  yuan and dollars at all: the page publishes both columns and each wallet uses its own.
- Amber "low balance" is now ¥30 or $5 instead of ¥5.
- Roubles are an option, not a default: a new checkbox `convert_to_rub` (off) adds `≈ 1024₽` next to
  the balance, for either wallet. Settings are two rouble rates — `rate_rub_per_cny` and
  `rate_rub_per_usd`; the old `rate_usd_per_cny` is folded into the latter on first run so an
  existing install keeps its number.

## 1.3.1 — 2026-12-12

One line, one number — and the documentation stops drifting.

- **A session that crosses a tariff window** is priced by the window it is in when rendered. That was already
  true; it is now stated in README ▸ Honest limits instead of being appended to the tooltip. An earlier build of
  this version carried a `priced at the current rate` marker and it was dropped: the tooltip is a single line
  (`сессия ≈¥5,891 • выходные • баланс ¥75,56`), and a caveat that long does not belong in it.
- README cleanup: the install command appears once (above the fold; the Install section refers to it), the two
  contradicting `Local reads` bullets are one, the settings path says `DeepSeek Cost` again, the spend is
  described as read from the stored session row rather than recomputed from the cache-hit percentage, and the
  endpoints table lists both routes.

## 1.3.0 — 2026-12-08

The chip now shows the cost of the session **from its start**, not from the last runtime rebuild.

- Hermes paints the live token counters of the current agent runtime (`agent.session_input_tokens`),
  and those start again at zero every time it builds a fresh runtime — which is exactly what happens
  when the prompt cache is re-warmed. The chip followed those numbers, so its price visibly reset.
- It now prices the session's own stored row instead: `sessions.input_tokens` /
  `output_tokens` / `cache_read_tokens` accumulate for the life of the session. New read-only route
  `GET /spend?session=<id>` returns those three counts plus the model; the live counters stay as the
  fallback while no row answers yet (a brand-new session, first turn).
- Cache reads are now read instead of reconstructed from the hit percentage, so the arithmetic is
  exact rather than an estimate.

## 1.2.1 — 2026-12-02

Catalog review fixes.

- The key is read **only** through `agent.secret_scope.get_secret`. The `.env` fallback is gone: it could
  pick up another profile's key when the request carried no profile scope, and show one profile's balance
  for another. A missing key, or an unbound scope, is now the chip's existing `balance — (key not set)` state.
- The balance cache is keyed by the resolved key (a SHA-256 prefix), so switching profile or key never
  serves the previous account's numbers. At most four accounts are kept.
- `install.sh` / `install.ps1` copy the current layout (`plugin.yaml`, `desktop/`, `dashboard/`) and write the
  desktop-half marker — they no longer reference the removed root `plugin.json` / `plugin.js`.
- The key-not-set error string is English, the chip localises the frame around it.

## 1.2.0 — 2026-11-30

- Renamed `deepseek-quota` → `deepseek-cost`: the chip reports spend and balance, not a quota. The plugin
  id changed, so an existing install must be removed and installed again once; GitHub redirects the old URL.
  Settings keep their keys (`rate_rub_per_cny`, `rate_usd_per_cny`) but now live under
  `plugins.entries.deepseek-cost`.

## 1.1.0 — 2026-11-30

- Catalog-ready layout: `plugin.yaml` manifest, `desktop/plugin.js`, `dashboard/` backend — the
  package installs directly with `hermes plugins install dmrn210/hermes-deepseek-quota`.
- Exchange rates are plugin settings (`config_schema`: `rate_rub_per_cny`, `rate_usd_per_cny`),
  edited in Settings ▸ Plugins or with `hermes plugins config deepseek-quota`; the constants in
  `desktop/plugin.js` are defaults only.
- The balance backend reads the key through Hermes' secret scope first, `.env` only as a fallback.
- Disclosure section and a comparison with `deepseek-meter` in the README.

## 1.0.0 — 2026-11-27

## 1.0.0 — 2026-11-27

- Status-bar chip with the estimated spend of the running session in yuan.
- DeepSeek tariff windows: peak 01:00–04:00 and 06:00–10:00 UTC on weekdays, off-peak
  (half price) otherwise and all weekend; the tooltip names the current window.
- Account balance via a local dashboard backend (`GET /balance`), cached 45 s, key never
  leaving the gateway process. Amber chip below ¥5.
- No spend reported when the session runs on a non-DeepSeek model.
- English and Russian strings, following the app language.
- Toggle in the status bar's own visibility menu ("DeepSeek spend").
