# deepseek-cost — installs the package into your Hermes home. Does not touch config.
$ErrorActionPreference = 'Stop'
$root = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:LOCALAPPDATA 'hermes' }
if (-not (Test-Path $root)) { throw "Hermes home not found: $root (set HERMES_HOME)" }

# 1. the whole package: manifest, desktop half, dashboard backend, docs
$pkg = Join-Path $root 'plugins\deepseek-cost'
New-Item -ItemType Directory -Force -Path $pkg | Out-Null
foreach ($item in @('plugin.yaml', 'desktop', 'dashboard', 'docs', 'README.md', 'INSTALL.md', 'CHANGELOG.md', 'LICENSE')) {
    $src = Join-Path $PSScriptRoot $item
    if (Test-Path $src) { Copy-Item -Path $src -Destination $pkg -Recurse -Force }
}
Write-Host "package:  $PSScriptRoot -> $pkg"

# 2. the desktop half where the app loads plugins from: plugin.js + the marker that
#    pairs this folder with the agent half (the app reads .hermes-package.json)
$desktop = Join-Path $root 'desktop-plugins\deepseek-cost'
New-Item -ItemType Directory -Force -Path $desktop | Out-Null
Copy-Item -Path (Join-Path $pkg 'desktop\plugin.js') -Destination (Join-Path $desktop 'plugin.js') -Force
$marker = [ordered]@{
    package = 'deepseek-cost'
    source  = (Join-Path $pkg 'desktop')
    repo    = 'https://github.com/dmrn210/hermes-deepseek-cost.git'
} | ConvertTo-Json
Set-Content -Path (Join-Path $desktop '.hermes-package.json') -Value $marker -Encoding utf8
Write-Host "desktop:  plugin.js + marker -> $desktop"

Write-Host ""
Write-Host "Next:"
Write-Host "  1) hermes plugins enable deepseek-cost      (adds it to plugins.enabled)"
Write-Host "  2) restart Hermes"
Write-Host "  3) Settings > Plugins > DeepSeek Cost: set the exchange rates you want"
Write-Host "  4) status bar > right-click > tick `"DeepSeek spend`""
Write-Host ""
Write-Host "The balance call needs DEEPSEEK_API_KEY in the Hermes profile secret scope"
Write-Host "(the same key hermes itself uses). Without it the chip shows `"key not set`"."
