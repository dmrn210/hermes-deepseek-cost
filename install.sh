#!/bin/sh
# deepseek-cost - installs the package into your Hermes home. Does not touch config.
set -eu
H="${HERMES_HOME:-$HOME/.hermes}"
[ -d "$H" ] || { echo "Hermes home not found: $H (set HERMES_HOME)" >&2; exit 1; }

# 1. the whole package: manifest, desktop half, dashboard backend, docs
pkg="$H/plugins/deepseek-cost"
mkdir -p "$pkg"
for item in plugin.yaml desktop dashboard docs README.md INSTALL.md CHANGELOG.md LICENSE; do
    [ -e "$item" ] && cp -R "$item" "$pkg"/
done
echo "package:  $(pwd) -> $pkg"

# 2. the desktop half where the app loads plugins from: plugin.js + the marker that
#    pairs this folder with the agent half (the app reads .hermes-package.json)
desktop="$H/desktop-plugins/deepseek-cost"
mkdir -p "$desktop"
cp "$pkg/desktop/plugin.js" "$desktop/plugin.js"
cat > "$desktop/.hermes-package.json" <<JSON
{"package": "deepseek-cost", "source": "$pkg/desktop", "repo": "https://github.com/dmrn210/hermes-deepseek-cost.git"}
JSON
echo "desktop:  plugin.js + marker -> $desktop"

cat <<'TXT'

Next:
  1) hermes plugins enable deepseek-cost      (adds it to plugins.enabled)
  2) restart Hermes
  3) Settings > Plugins > DeepSeek Cost: set the exchange rates you want
  4) status bar > right-click > tick "DeepSeek spend"

The balance call needs DEEPSEEK_API_KEY in the Hermes profile secret scope
(the same key `hermes` itself uses). Without it the chip shows "key not set".
TXT
