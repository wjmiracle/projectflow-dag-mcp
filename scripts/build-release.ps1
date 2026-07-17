param(
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$releaseRoot = Join-Path $root 'release'
$releaseName = "projectflow-dag-mcp-$version"
$staging = Join-Path $releaseRoot $releaseName
$archive = Join-Path $releaseRoot "$releaseName.zip"
$checksum = "$archive.sha256"

New-Item -ItemType Directory -Path $releaseRoot -Force | Out-Null
$resolvedReleaseRoot = (Resolve-Path -LiteralPath $releaseRoot).Path.TrimEnd('\') + '\'
$stagingFull = [System.IO.Path]::GetFullPath($staging)
if (-not $stagingFull.StartsWith($resolvedReleaseRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Unsafe staging path: $stagingFull"
}

& npm.cmd --prefix (Join-Path $root 'projectflow-mcp') run build
if ($LASTEXITCODE) { throw 'MCP bundle build failed' }
if (-not $SkipTests) {
    & npm.cmd --prefix (Join-Path $root 'projectflow-mcp') test
    if ($LASTEXITCODE) { throw 'MCP tests failed' }
    & node (Join-Path $root 'scripts\validate-release.js')
    if ($LASTEXITCODE) { throw 'Release validation failed' }
}

if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive -Force }
if (Test-Path -LiteralPath $checksum) { Remove-Item -LiteralPath $checksum -Force }
New-Item -ItemType Directory -Path $staging -Force | Out-Null

$files = @(
    'plugin.json', 'mcp_config.json',
    'gemini-extension.json', 'GEMINI.md',
    'README.md', 'LICENSE', 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'package.json',
    'index.html', 'index.css', 'app.js',
    'projectflow.schema.json', 'projectflow-prompt-template.md'
)
foreach ($file in $files) {
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination (Join-Path $staging $file)
}

$manual = Get-ChildItem -LiteralPath $root -File -Filter '*.md' | Where-Object {
    $_.Name -notin @('README.md', 'GEMINI.md', 'projectflow-prompt-template.md')
} | Select-Object -First 1
if (-not $manual) { throw 'The user manual Markdown file is missing' }
Copy-Item -LiteralPath $manual.FullName -Destination (Join-Path $staging $manual.Name)

foreach ($sample in Get-ChildItem -LiteralPath $root -File -Filter '*.json' | Where-Object { $_.Name -match '(dev|project)\.json$' }) {
    Copy-Item -LiteralPath $sample.FullName -Destination (Join-Path $staging $sample.Name)
}

foreach ($directory in @('dist', 'skills', 'commands', 'adapters', 'examples', 'docs')) {
    Copy-Item -LiteralPath (Join-Path $root $directory) -Destination (Join-Path $staging $directory) -Recurse
}

$agy = Get-Command agy -ErrorAction SilentlyContinue
if ($agy) {
    & agy plugin validate $staging
    if ($LASTEXITCODE) { throw 'Packaged Antigravity plugin validation failed' }
}

Compress-Archive -LiteralPath $staging -DestinationPath $archive -CompressionLevel Optimal
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath $checksum -Value "$hash  $(Split-Path -Leaf $archive)" -Encoding ascii

Write-Host "Release directory: $staging"
Write-Host "Release archive:   $archive"
Write-Host "SHA-256:           $hash"
