# deepseek-quota — installs the package into your Hermes home. Does not touch config.
$ErrorActionPreference = 'Stop'
$root = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:LOCALAPPDATA 'hermes' }
if (-not (Test-Path $root)) { throw "Hermes home not found: $root (set HERMES_HOME)" }

# 1. the whole package: manifest + desktop half + dashboard backend
$pkg = Join-Path $root 'plugins\deepseek-quota'
New-Item -ItemType Directory -Force -Path $pkg | Out-Null
foreach ($item in @('plugin.json', 'plugin.js', 'README.md', 'LICENSE', 'dashboard', 'docs')) {
    $src = Join-Path $PSScriptRoot $item
    if (Test-Path $src) { Copy-Item -Path $src -Destination $pkg -Recurse -Force }
}
Write-Host "package:  $PSScriptRoot -> $pkg"

# 2. the desktop half where the app loads plugins from
$desktop = Join-Path $root 'desktop-plugins\deepseek-quota'
New-Item -ItemType Directory -Force -Path $desktop | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot 'plugin.js') -Destination $desktop -Force
Write-Host "desktop:  plugin.js -> $desktop"

Write-Host ""
Write-Host "Next:"
Write-Host "  1) hermes config get plugins.enabled      (see what is already enabled)"
Write-Host "  2) hermes config set plugins.enabled '[... ,`"deepseek-quota`"]'"
Write-Host "  3) restart Hermes"
Write-Host "  4) right-click the status bar -> tick `"DeepSeek spend`""
Write-Host ""
Write-Host "DEEPSEEK_API_KEY must be present in $root\.env"
