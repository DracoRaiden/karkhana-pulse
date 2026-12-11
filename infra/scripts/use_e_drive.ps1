# Redirects all temp files, package caches, CDK/JSII caches, global CLIs,
# and AWS credentials/config strictly onto Drive E: (zero writes to Drive C:).
# Usage in PowerShell:  . .\infra\scripts\use_e_drive.ps1

$RepoRoot  = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$ToolsRoot = Join-Path $RepoRoot ".tools"

$Dirs = @(
    "$ToolsRoot\temp",
    "$ToolsRoot\pip-cache",
    "$ToolsRoot\npm-cache",
    "$ToolsRoot\npm-global",
    "$ToolsRoot\jsii-cache",
    "$ToolsRoot\aws"
)
foreach ($d in $Dirs) {
    if (-not (Test-Path $d)) {
        New-Item -ItemType Directory -Force -Path $d | Out-Null
    }
}

# 1. Temp directories (Windows, Python, Node, CDK bundling)
$env:TEMP   = "$ToolsRoot\temp"
$env:TMP    = "$ToolsRoot\temp"
$env:TMPDIR = "$ToolsRoot\temp"

# 2. pip & npm caches + npm global prefix on E:
$env:PIP_CACHE_DIR     = "$ToolsRoot\pip-cache"
$env:NPM_CONFIG_CACHE  = "$ToolsRoot\npm-cache"
$env:NPM_CONFIG_PREFIX = "$ToolsRoot\npm-global"

# 3. AWS CDK Python (jsii) runtime cache on E: (saves ~80 MB on C:)
$env:JSII_RUNTIME_PACKAGE_CACHE_ROOT = "$ToolsRoot\jsii-cache"

# 4. AWS CLI & boto3 config/credentials on E:
$env:AWS_CONFIG_FILE             = "$ToolsRoot\aws\config"
$env:AWS_SHARED_CREDENTIALS_FILE = "$ToolsRoot\aws\credentials"
$env:AWS_DEFAULT_REGION          = "ap-southeast-2"

# 5. Prepend E: virtualenv + E: npm-global to PATH
$VenvScripts = Join-Path $RepoRoot ".venv\Scripts"
$NpmGlobal   = "$ToolsRoot\npm-global"
foreach ($p in @($NpmGlobal, $VenvScripts)) {
    if ($env:Path -notlike "*$p*") {
        $env:Path = "$p;$env:Path"
    }
}

$env:PYTHONPATH = $RepoRoot

Write-Host "[E-Drive Active] TEMP, pip/npm/jsii caches, AWS config, CDK & venv locked to: $ToolsRoot" -ForegroundColor Green
