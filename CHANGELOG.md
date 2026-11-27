# Changelog

## Unreleased

- Unified package layout (`plugin.json` + `plugin.js` at the root, `dashboard/` backend), so
  `hermes plugins install dmrn210/hermes-deepseek-quota` installs it directly.

## 1.0.0 — 2026-11-27

- Status-bar chip with the estimated spend of the running session in yuan.
- DeepSeek tariff windows: peak 01:00–04:00 and 06:00–10:00 UTC on weekdays, off-peak
  (half price) otherwise and all weekend; the tooltip names the current window.
- Account balance via a local dashboard backend (`GET /balance`), cached 45 s, key never
  leaving the gateway process. Amber chip below ¥5.
- No spend reported when the session runs on a non-DeepSeek model.
- English and Russian strings, following the app language.
- Toggle in the status bar's own visibility menu ("DeepSeek spend").
