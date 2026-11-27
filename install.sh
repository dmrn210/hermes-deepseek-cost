#!/bin/sh
# deepseek-quota - copies both plugin halves into your Hermes home. Does not touch config.
set -eu
H="${HERMES_HOME:-$HOME/.hermes}"
[ -d "$H" ] || { echo "Hermes home not found: $H (set HERMES_HOME)" >&2; exit 1; }

mkdir -p "$H/desktop-plugins" "$H/plugins"
cp -R "desktop-plugins/deepseek-quota" "$H/desktop-plugins/"
cp -R "plugins/deepseek-quota" "$H/plugins/"
echo "copied into $H"

cat <<'TXT'

Next:
  1) hermes config get plugins.enabled      (see what is already enabled)
  2) hermes config set plugins.enabled '[... ,"deepseek-quota"]'
  3) restart Hermes
  4) right-click the status bar -> tick "DeepSeek spend"

DEEPSEEK_API_KEY must be present in $HERMES_HOME/.env
TXT
