#!/usr/bin/env pwsh
# Usage: .\scripts\create-deploy-user.ps1
[CmdletBinding()]
param(
    [string]$EnvFile = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env')
)

# Run once: creates the login (LOGIN_NAME in .env) that scripts/deploy.ps1 uses.
#
# If PASSWORD is empty in .env, a random one is saved there first. The user is
# then created on the server, in the "sudo" group, with that password. If the
# user already exists, only its password changes. sudo asks for the
# password of ADMIN, an existing login that may use sudo.

$ErrorActionPreference = 'Stop'

$lines = @(Get-Content -LiteralPath $EnvFile)
$settings = @{}
foreach ($line in $lines) {
    if ($line -match '^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$') {
        $settings[$Matches[1]] = $Matches[2]
    }
}

$server = $settings['HOST']
$newUser = $settings['LOGIN_NAME']
$admin = $settings['ADMIN']
$sshPort = if ($settings['PORT']) { $settings['PORT'] } else { '22' }

if ($server -notmatch '^[A-Za-z0-9][A-Za-z0-9.-]*$') { throw "HOST is missing or not valid in $EnvFile." }
if ($sshPort -notmatch '^\d{1,5}$') { throw "PORT is not a number in $EnvFile." }
if ($admin -notmatch '^[A-Za-z_][A-Za-z0-9_.-]*$') { throw "ADMIN is missing or not valid in $EnvFile." }
if ($newUser -notmatch '^[a-z_][a-z0-9_-]*$') { throw "LOGIN_NAME is missing or not valid in $EnvFile." }
if ($newUser -in 'root', $admin) { throw 'LOGIN_NAME must be a separate login, not an existing administrator.' }
if (-not $settings.ContainsKey('PASSWORD')) { throw "There is no PASSWORD= line in $EnvFile." }

$password = $settings['PASSWORD']
if (-not $password) {
    $bytes = [byte[]]::new(24)
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($bytes)
    $generator.Dispose()
    # Letters, digits, - and _ only: 32 characters.
    $password = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_')

    $lines = $lines -replace '^\s*PASSWORD\s*=\s*$', "PASSWORD=$password"
    [IO.File]::WriteAllLines($EnvFile, [string[]]$lines)
    Write-Host "== Saved a new password in $EnvFile"
}

$sshOptions = @('-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')
$temporaryFolder = Join-Path ([IO.Path]::GetTempPath()) "cathay-user-$([guid]::NewGuid().ToString('N'))"
$remoteFolder = "cathay-user-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $temporaryFolder | Out-Null

# This runs on the server.
$remoteScript = @'
set -eu
if ! id -u '{{USER}}' >/dev/null 2>&1; then
    useradd --create-home --shell /bin/bash '{{USER}}'
fi
usermod --append --groups sudo '{{USER}}'
chpasswd < "$(dirname "$0")/password"
echo "The user {{USER}} is ready"
'@
$remoteScript = $remoteScript.Replace('{{USER}}', $newUser)

Push-Location $temporaryFolder
try {
    # The password travels in a file that only ADMIN can read, and which is
    # deleted right after, so it never appears on a command line.
    [IO.File]::WriteAllText((Join-Path $temporaryFolder 'password'), "${newUser}:$password`n")
    [IO.File]::WriteAllText((Join-Path $temporaryFolder 'create.sh'), ($remoteScript -replace "`r", '') + "`n")

    ssh -p $sshPort @sshOptions "$admin@$server" "mkdir -m 700 $remoteFolder"
    if ($LASTEXITCODE -ne 0) { throw "Connecting as $admin failed (exit code $LASTEXITCODE)." }

    scp -q -P $sshPort @sshOptions password create.sh "$admin@${server}:$remoteFolder/"
    $uploadExitCode = $LASTEXITCODE

    if ($uploadExitCode -eq 0) {
        Write-Host "== sudo asks for the password of $admin"
        ssh -t -p $sshPort @sshOptions "$admin@$server" "sudo bash $remoteFolder/create.sh; r=`$?; rm -rf $remoteFolder; exit `$r"
    }
    else {
        ssh -p $sshPort @sshOptions "$admin@$server" "rm -rf $remoteFolder"
        throw "The upload failed (exit code $uploadExitCode)."
    }
    if ($LASTEXITCODE -ne 0) { throw "Creating the user failed (exit code $LASTEXITCODE)." }
}
finally {
    Pop-Location
    Remove-Item -LiteralPath $temporaryFolder -Recurse -Force
}

Write-Host '== Done. You can now run .\scripts\deploy.ps1'
