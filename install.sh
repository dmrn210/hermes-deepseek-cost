#!/bin/sh
# deepseek-quota - installs the package into your Hermes home. Does not touch config.
set -eu
H="${HERMES_HOME:-$HOME/.hermes}"
[ -d "$H" ] || { echo "Hermes home not found: $H (set HERMES_HOME)" >&2; exit 1; }

# 1. the whole package: manifest + desktop half + dashboard backend
pkg="$H/plugins/deepseek-quota"
mkdir -p "$pkg"
cp -R plugin.json plugin.js README.md LICENSE dashboard docs "$pkg"/ 2>/dev/null || \
  cp -R plugin.json plugin.js dashboard "$pkg"/
echo "package:  $(pwd) -> $pkg"

# 2. the desktop half where the app loads plugins from
desktop="$H/desktop-plugins/deepseek-quota"
mkdir -p "$desktop"
cp plugin.js "$desktop"/
echo "desktop:  plugin.js -> $desktop"

cat <<'TXT'

Next:
  1) hermes config get plugins.enabled      (see what is already enabled)
  2) hermes config set plugins.enabled '[... ,"deepseek-quota"]'
  3) restart Hermes
  4) right-click the status bar -> tick "DeepSeek spend"

DEEPSEEK_API_KEY must be present in $HERMES_HOME/.env
TXT
