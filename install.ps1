# deepseek-quota — copies both plugin halves into your Hermes home. Does not touch config.
$ErrorActionPreference = 'Stop'
$root = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:LOCALAPPDATA 'hermes' }
if (-not (Test-Path $root)) { throw "Hermes home not found: $root (set HERMES_HOME)" }

foreach ($pair in @(@('desktop-plugins\deepseek-quota', 'desktop-plugins'), @('plugins\deepseek-quota', 'plugins'))) {
    $src = Join-Path $PSScriptRoot $pair[0]
    $dstParent = Join-Path $root $pair[1]
    if (-not (Test-Path $src)) { throw "Missing $src - unpack the whole repo first" }
    New-Item -ItemType Directory -Force -Path $dstParent | Out-Null
    Copy-Item -Path $src -Destination $dstParent -Recurse -Force
    Write-Host "copied: $src -> $dstParent"
}

Write-Host ""
Write-Host "Next:"
Write-Host "  1) hermes config get plugins.enabled      (see what is already enabled)"
Write-Host "  2) hermes config set plugins.enabled '[... ,`"deepseek-quota`"]'"
Write-Host "  3) restart Hermes"
Write-Host "  4) right-click the status bar -> tick `"DeepSeek spend`""
Write-Host ""
Write-Host "DEEPSEEK_API_KEY must be present in $root\.env"
