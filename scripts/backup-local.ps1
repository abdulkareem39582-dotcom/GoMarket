param(
    [switch]$PruneOlderBackups,
    [ValidateRange(1, 365)]
    [int]$KeepLatestBackups = 14
)

$ErrorActionPreference = "Stop"

# GoMarket local encrypted database backup.
# Prerequisites:
#   1. Supabase CLI installed and authenticated (supabase login)
#   2. Run once from the GoMarket project folder: supabase link --project-ref rxfqmhcgdzcyqnaezxfp
#   3. 7-Zip installed and available as 7z.exe
#
# IMPORTANT: Supabase CLI excludes the managed auth and storage schemas.
# Auth users and Storage objects are NOT included in this database archive.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = "$(Get-Date -Format 'yyyyMMdd-HHmmss')-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"

function Assert-Command($Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command '$Name' was not found. Install it and reopen PowerShell."
    }
}
function Invoke-Checked($Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed with exit code $LASTEXITCODE : $Exe"
    }
}

Assert-Command "supabase"
$SevenZip = Get-Command "7z.exe" -ErrorAction SilentlyContinue
if ($SevenZip) {
    $SevenZipPath = $SevenZip.Source
} else {
    $Candidates = @(
        (Join-Path $env:ProgramFiles "7-Zip\7z.exe"),
        (Join-Path ([Environment]::GetFolderPath("ProgramFilesX86")) "7-Zip\7z.exe")
    )
    $SevenZipPath = $Candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $SevenZipPath) {
    throw "7-Zip was not found. Install 7-Zip, then run this script again."
}

New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
try {
    Write-Host "Exporting database roles..."
    Invoke-Checked "supabase" @("db", "dump", "--remote", "--file", (Join-Path $WorkDir "roles.sql"), "--role-only")

    Write-Host "Exporting database schema..."
    Invoke-Checked "supabase" @("db", "dump", "--remote", "--file", (Join-Path $WorkDir "schema.sql"))

    Write-Host "Exporting database records..."
    Invoke-Checked "supabase" @("db", "dump", "--remote", "--file", (Join-Path $WorkDir "data.sql"), "--use-copy", "--data-only", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes")

    foreach ($File in @("roles.sql", "schema.sql", "data.sql")) {
        $Path = Join-Path $WorkDir $File
        if (-not (Test-Path $Path) -or (Get-Item $Path).Length -eq 0) {
            throw "Expected export '$File' is missing or empty. No archive was created."
        }
    }

    Write-Host ""
    Write-Host "7-Zip will prompt you for an encryption password."
    Write-Host "Keep this password separately; without it, the backup cannot be opened."
    Invoke-Checked $SevenZipPath @("a", "-t7z", "-mhe=on", "-p", $Archive, (Join-Path $WorkDir "*"))

    if (-not (Test-Path $Archive) -or (Get-Item $Archive).Length -eq 0) {
        throw "Encrypted archive was not created."
    }

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip $KeepLatestBackups |
            Remove-Item -Force
    } else {
        Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
    }

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "Reminder: Auth users and Storage files are not included yet."
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
