# Changelog

## 1.3.2 — 2026-12-12

Reverts the tooltip marker from 1.3.1. The chip keeps one line and one number.

- `priced at the current rate` / `по текущему окну` is gone, along with the boundary walk behind it and the
  `started_at` column the route returned only for it. The tooltip is back to
  `сессия ≈¥5,891 • выходные • баланс ¥75,56`.
- The limitation itself has not changed and is still stated in README ▸ Honest limits: a session that runs
  from one tariff window into the next is priced by the window it is in when rendered.

## 1.3.1 — 2026-12-12

The estimate says when it cannot be exact.

- One session can span a tariff change (peak → off-peak → peak). Pricing all of its tokens at the current
  rate is then wrong for part of the history, so the chip now reads the session's `started_at` and, when any
  peak/weekend boundary fell inside the session, appends `priced at the current rate` / `по текущему окну` to
  the tooltip instead of presenting one rate as exact.
- Boundaries are walked individually, not just the two ends: a peak→off-peak→peak session looks identical at
  both ends and still crosses two of them.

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
