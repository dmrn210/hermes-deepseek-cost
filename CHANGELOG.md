# Changelog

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
