#!/usr/bin/env pwsh
# Usage: .\scripts\deploy.ps1
[CmdletBinding()]
param(
    # Describes the changes, if there are any to commit.
    [string]$Message = 'Automated deployment',
    [string]$EnvFile = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env')
)

# Deploys Cathay to the web server described in .env. This file is public, so
# nothing about the server may be written here.
#
# 1. Runs the unit tests. If one fails, nothing is deployed.
# 2. Commits every change and pushes the current branch to GitHub. If that
#    fails, nothing is deployed.
# 3. Packs the game and uploads it with scp. The local high scores go along, but
#    the server only uses them if it has none yet.
# 4. Runs deploy/install.sh on the server, with sudo.
# 5. Replaces data/high_score.txt on this computer with the server's.
# 6. Checks that the site answers.
#
# Settings in .env:
#   HOST        the name of the web site, also used for SSH
#   PORT        the SSH port (22 if empty)
#   LOGIN_NAME  a login that may use sudo; scripts/create-deploy-user.ps1
#               creates it
#   PASSWORD    its password. If empty, ssh uses a key and sudo asks.
#   APP_PORT    a free local port on the server. nginx may use the next one.
#
# This computer must already know the server's SSH key: connect to HOST once
# with ssh to accept it.

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot

function Assert-Success([string]$Message) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Message (exit code $LASTEXITCODE)."
    }
}

foreach ($tool in 'node', 'git', 'tar', 'scp', 'ssh') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool was not found."
    }
}

# --- Settings ----------------------------------------------------------------

if (-not (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
    throw "Settings file not found: $EnvFile. Copy .env.example to .env and fill it in."
}

$settings = @{}
foreach ($line in Get-Content -LiteralPath $EnvFile) {
    if ($line -match '^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$') {
        $settings[$Matches[1]] = $Matches[2] -replace '^(["''])(.*)\1$', '$2'
    }
}

$server = $settings['HOST']
$user = $settings['LOGIN_NAME']
$password = $settings['PASSWORD']
$sshPort = if ($settings['PORT']) { $settings['PORT'] } else { '22' }
$appPort = $settings['APP_PORT']

# These values end up in commands, so they must stay plain.
if ($server -notmatch '^[A-Za-z0-9][A-Za-z0-9.-]*$') { throw "HOST is missing or not valid in $EnvFile." }
if ($user -notmatch '^[A-Za-z_][A-Za-z0-9_.-]*$') { throw "LOGIN_NAME is missing or not valid in $EnvFile." }
if ($sshPort -notmatch '^\d{1,5}$') { throw "PORT is not a number in $EnvFile." }
if ($appPort -notmatch '^\d{4,5}$') { throw "APP_PORT is missing or not valid in $EnvFile." }

# --- 1. Unit tests -----------------------------------------------------------

Write-Host '== Running the unit tests'
Push-Location $repoRoot
try {
    $testOutput = node --test
    if ($LASTEXITCODE -ne 0) {
        $testOutput | Write-Host
        throw 'A unit test failed; nothing was deployed.'
    }
}
finally {
    Pop-Location
}

# --- 2. Commit and push to GitHub --------------------------------------------

Push-Location $repoRoot
try {
    if ((git remote) -notcontains 'origin') {
        throw 'This repository has no "origin" remote to push to; nothing was deployed.'
    }

    git add --all
    Assert-Success 'git add failed; nothing was deployed'

    # .gitignore keeps these out. Make sure of it, because they are private.
    if (git ls-files -- .env data/CATHAY data/CATHAY.txt) {
        throw '.env or the original program would be published; nothing was committed or deployed.'
    }

    if (git status --porcelain) {
        Write-Host '== Committing the changes'
        git commit --quiet -m $Message
        Assert-Success 'git commit failed; nothing was deployed'
    }

    Write-Host '== Pushing to GitHub'
    git push --set-upstream origin HEAD
    Assert-Success 'git push failed; nothing was deployed'
}
finally {
    Pop-Location
}

# --- 3 and 4. Upload and install ---------------------------------------------

$localScores = Join-Path $repoRoot 'data/high_score.txt'
$remoteScores = '/var/lib/cathay/high_score.txt'

# This runs on the server.
$remoteScript = @'
set -euo pipefail
archive="$HOME/{{ARCHIVE}}"
folder="$(mktemp -d)"
trap 'rm -rf "$folder" "$archive"' EXIT
tar -xzf "$archive" -C "$folder"
installer="$folder/deploy/install.sh"
sed -i 's/\r$//' "$installer"
set -- bash "$installer" --domain '{{DOMAIN}}' --port '{{PORT}}'
if [ '{{HAS_PASSWORD}}' = yes ]; then
    # The password arrives through the input, never on a command line.
    IFS= read -r password || true
    printf '%s\n' "${password%$'\r'}" | sudo -S -p '' "$@"
else
    sudo "$@"
fi
'@

$archive = "cathay-deploy-$([guid]::NewGuid().ToString('N')).tgz"
$values = @{
    '{{ARCHIVE}}' = $archive
    '{{DOMAIN}}' = $server
    '{{PORT}}' = $appPort
    '{{HAS_PASSWORD}}' = if ($password) { 'yes' } else { 'no' }
}
foreach ($key in $values.Keys) {
    $remoteScript = $remoteScript.Replace($key, $values[$key])
}

# The script travels as base64, so that no quoting can go wrong on the way.
$remoteScript = $remoteScript -replace "`r", ''
$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($remoteScript))
$command = 'f=$(mktemp) && echo ' + $encoded + ' | base64 -d > $f && bash $f; r=$?; rm -f $f; exit $r'

$temporaryFolder = Join-Path ([IO.Path]::GetTempPath()) "cathay-deploy-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $temporaryFolder | Out-Null

$askpassVariables = 'SSH_ASKPASS', 'SSH_ASKPASS_REQUIRE', 'CATHAY_DEPLOY_PASSWORD'
$savedVariables = @{}
foreach ($name in $askpassVariables) {
    $savedVariables[$name] = [Environment]::GetEnvironmentVariable($name)
}

# From the temporary folder, so that tar and scp get a plain file name: some
# versions take the "C:" of a full path for the name of a server.
Push-Location $temporaryFolder
try {
    $sshOptions = @('-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')

    if ($password) {
        # ssh and scp get the password by running this helper, which reads it
        # from the environment.
        $askpass = Join-Path $temporaryFolder 'askpass.cmd'
        Set-Content -LiteralPath $askpass -Encoding Ascii -Value '@powershell -NoProfile -Command "[Console]::Out.Write($env:CATHAY_DEPLOY_PASSWORD)"'
        $env:SSH_ASKPASS = $askpass
        $env:SSH_ASKPASS_REQUIRE = 'force'
        $env:CATHAY_DEPLOY_PASSWORD = $password
        $sshOptions += '-o', 'NumberOfPasswordPrompts=1'
    }

    Write-Host '== Packing the game'
    $content = @('public', 'src', 'deploy', 'package.json', 'data/names.json', 'data/strings.json')
    if (Test-Path -LiteralPath $localScores -PathType Leaf) {
        $content += 'data/high_score.txt'
    }
    tar -czf $archive -C $repoRoot @content
    Assert-Success 'Packing failed'

    Write-Host "== Uploading to ${server}:$sshPort"
    scp -q -P $sshPort @sshOptions $archive "$user@${server}:$archive"
    Assert-Success 'The upload failed; nothing was deployed'

    Write-Host "== Installing on $server"
    if ($password) {
        $OutputEncoding = [Text.UTF8Encoding]::new($false)
        $password | ssh -p $sshPort @sshOptions "$user@$server" $command
    }
    else {
        ssh -t -p $sshPort @sshOptions "$user@$server" $command
    }
    Assert-Success 'The installation on the server failed'

    # --- 5. Bring back the high scores ---

    # The answer is 1 when the server has no high scores yet.
    $null | ssh -p $sshPort @sshOptions "$user@$server" "test -f $remoteScores"
    if ($LASTEXITCODE -eq 0) {
        Write-Host '== Downloading the high scores'
        # The local file is only replaced once the download is complete.
        scp -q -P $sshPort @sshOptions "$user@${server}:$remoteScores" 'high_score.txt'
        if ($LASTEXITCODE -eq 0) {
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $localScores) | Out-Null
            Move-Item -LiteralPath 'high_score.txt' -Destination $localScores -Force
        }
        else {
            Write-Warning 'The high scores could not be downloaded; the local ones were kept.'
        }
    }
    elseif ($LASTEXITCODE -ne 1) {
        Write-Warning 'The high scores could not be checked; the local ones were kept.'
    }
}
finally {
    Pop-Location
    foreach ($name in $askpassVariables) {
        [Environment]::SetEnvironmentVariable($name, $savedVariables[$name])
    }
    Remove-Item -LiteralPath $temporaryFolder -Recurse -Force
}

# --- 6. Check the site -------------------------------------------------------

$url = "https://$server/"
try {
    $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20
    if ($page.Content -notmatch '<title>Cathay</title>') {
        throw 'another page answered'
    }
    Write-Host "== Cathay is live at $url"
}
catch {
    Write-Warning "The game is installed, but $url does not show it from here yet: $($_.Exception.Message)"
    Write-Warning 'Check the DNS record, and that ports 80 and 443 reach the server.'
}
