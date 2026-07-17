param(
    [ValidateSet('Validate', 'Link', 'Install')]
    [string]$Action = 'Validate',
    [ValidateSet('Auto', 'Antigravity', 'Gemini')]
    [string]$Client = 'Auto',
    [switch]$Rebuild,
    [switch]$InstallAntigravitySkill,
    [switch]$InstallCodexSkill,
    [string]$AntigravitySkillsRoot = "$env:USERPROFILE\.gemini\antigravity-cli\skills",
    [string]$CodexSkillsRoot = "$env:USERPROFILE\.codex\skills"
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$mcpDir = Join-Path $root 'projectflow-mcp'
$bundle = Join-Path $root 'dist\projectflow-mcp.cjs'

$nodeVersion = (& node -p "process.versions.node").Trim()
if ([int]($nodeVersion.Split('.')[0]) -lt 20) {
    throw "ProjectFlow requires Node.js 20 or newer; found $nodeVersion"
}

if ($Rebuild -or -not (Test-Path -LiteralPath $bundle)) {
    & npm --prefix $mcpDir install --ignore-scripts
    if ($LASTEXITCODE) { throw 'npm install failed' }
    & npm --prefix $mcpDir run build
    if ($LASTEXITCODE) { throw 'MCP bundle build failed' }
}

& node (Join-Path $root 'scripts\validate-release.js')
if ($LASTEXITCODE) { throw 'Release validation failed' }

$agy = Get-Command agy -ErrorAction SilentlyContinue
$gemini = Get-Command gemini -ErrorAction SilentlyContinue
$useAntigravity = $Client -eq 'Antigravity' -or ($Client -eq 'Auto' -and $agy)
$useGemini = $Client -eq 'Gemini' -or ($Client -eq 'Auto' -and -not $agy -and $gemini)

if ($useAntigravity) {
    if (-not $agy) { throw 'Antigravity CLI (agy) was not found on PATH' }
    & agy plugin validate $root
    if ($LASTEXITCODE) { throw 'Antigravity plugin validation failed' }
}
elseif ($useGemini) {
    if (-not $gemini) { throw 'Gemini CLI was not found on PATH' }
    & gemini extensions validate $root
    if ($LASTEXITCODE) { throw 'Gemini extension validation failed' }
}
elseif ($Client -ne 'Auto') {
    throw "No validator is available for client $Client"
}
else {
    Write-Warning 'Neither agy nor gemini is on PATH; only the built-in release validation was run.'
}

function Install-Skill([string]$Source, [string]$Target) {
    $targetParent = Split-Path -Parent $Target
    New-Item -ItemType Directory -Path $targetParent -Force | Out-Null
    if (Test-Path -LiteralPath $Target) {
        $sourceHash = (Get-FileHash -LiteralPath $Source -Algorithm SHA256).Hash
        $targetHash = (Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash
        if ($sourceHash -eq $targetHash) {
            Write-Host "Skill already current: $Target"
            return
        }
        $backup = "$Target.bak.$(Get-Date -Format 'yyyyMMddHHmmss')"
        Copy-Item -LiteralPath $Target -Destination $backup
        Write-Host "Backed up existing skill: $backup"
    }
    Copy-Item -LiteralPath $Source -Destination $Target -Force
    Write-Host "Installed skill: $Target"
}

if ($InstallAntigravitySkill) {
    Install-Skill (Join-Path $root 'adapters\antigravity\auto-execute\SKILL.md') (Join-Path $AntigravitySkillsRoot 'auto-execute\SKILL.md')
}
if ($InstallCodexSkill) {
    $codexTarget = Join-Path $CodexSkillsRoot 'projectflow-execute'
    if (Test-Path -LiteralPath $codexTarget) {
        $codexBackup = "$codexTarget.bak.$(Get-Date -Format 'yyyyMMddHHmmss')"
        Copy-Item -LiteralPath $codexTarget -Destination $codexBackup -Recurse
        Write-Host "Backed up existing Codex skill: $codexBackup"
    }
    New-Item -ItemType Directory -Path $codexTarget -Force | Out-Null
    Copy-Item -Path (Join-Path $root 'adapters\codex\projectflow-execute\*') -Destination $codexTarget -Recurse -Force
    Write-Host "Installed Codex skill: $codexTarget"
}

if ($Action -ne 'Validate') {
    if ($useAntigravity) {
        if ($Action -eq 'Link') {
            throw 'Antigravity local plugins use Install. Its Link command is reserved for marketplace links.'
        }
        & agy plugin install $root
        if ($LASTEXITCODE) { throw 'Antigravity plugin installation failed' }
    }
    elseif ($useGemini) {
        if ($Action -eq 'Link') { & gemini extensions link $root }
        if ($Action -eq 'Install') { & gemini extensions install $root }
        if ($LASTEXITCODE) { throw "Gemini extension $Action failed" }
    }
    else {
        throw 'Install/Link requires Antigravity CLI (agy) or Gemini CLI on PATH.'
    }
}

$clientName = if ($useAntigravity) { 'Antigravity' } elseif ($useGemini) { 'Gemini' } else { 'generic' }
Write-Host "ProjectFlow $((Get-Content -LiteralPath (Join-Path $root 'gemini-extension.json') -Raw | ConvertFrom-Json).version) $clientName $Action completed."
