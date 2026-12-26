param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-z0-9]{20}$')]
    [string]$ProjectRef
)

$ErrorActionPreference = "Stop"

# GoMarket encrypted logical database backup.
# Usage (production): .\scripts\backup-local.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp
# Prerequisites: Supabase CLI authenticated; 7-Zip installed.
#
# IMPORTANT:
# - This exports only the selected Postgres database target.
# - Supabase-managed Auth and Storage schemas are excluded by pg_dump/CLI.
# - Storage object binaries and Auth users/configuration need separate recovery.
# - This script does NOT upload off-site and does NOT prove restoreability.
# - Never restore this archive over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
$ArchiveCreated = $false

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
    Write-Host "Exporting roles from project $ProjectRef..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "roles.sql"), "--role-only")

    Write-Host "Exporting schema from project $ProjectRef..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "schema.sql"))

    Write-Host "Exporting database records from project $ProjectRef..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "data.sql"), "--use-copy", "--data-only", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes")

    foreach ($File in @("roles.sql", "schema.sql", "data.sql")) {
        $Path = Join-Path $WorkDir $File
        if (-not (Test-Path $Path) -or (Get-Item $Path).Length -eq 0) {
            throw "Expected export '$File' is missing or empty. No verified archive will be retained."
        }
    }

    $Manifest = @(
        "GoMarket database logical backup",
        "Project ref: $ProjectRef",
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql",
        "Excluded: Supabase-managed Auth and Storage schemas; Storage object binaries; Auth users/configuration",
        "Restore status: NOT RESTORE-TESTED",
        "Off-site status: NOT UPLOADED"
    )
    $Manifest | Set-Content -Path (Join-Path $WorkDir "BACKUP-MANIFEST.txt") -Encoding UTF8

    Write-Host ""
    Write-Host "7-Zip will prompt you for an encryption password."
    Write-Host "Keep this password separately; without it, the backup cannot be opened."
    Invoke-Checked $SevenZipPath @("a", "-t7z", "-mhe=on", "-p", $Archive, (Join-Path $WorkDir "*"))
    $ArchiveCreated = $true

    if (-not (Test-Path $Archive) -or (Get-Item $Archive).Length -eq 0) {
        throw "Encrypted archive was not created."
    }

    Write-Host "Testing archive integrity. 7-Zip will prompt for the same password again."
    Invoke-Checked $SevenZipPath @("t", "-t7z", "-p", $Archive)

    $Hash = Get-FileHash -Path $Archive -Algorithm SHA256
    "$($Hash.Hash)  $(Split-Path $Archive -Leaf)" | Set-Content -Path $ChecksumFile -Encoding ASCII

    Write-Host ""
    Write-Host "Encrypted database archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: this is not an off-site backup or a restore test."
    Write-Host "Auth users/configuration and Storage objects require separate recovery."
    
    Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 14 |
        ForEach-Object {
            Remove-Item $_.FullName -Force
            if (Test-Path "$($_.FullName).sha256") {
                Remove-Item "$($_.FullName).sha256" -Force
            }
        }
}
catch {
    if ($ArchiveCreated -and (Test-Path $Archive)) {
        Remove-Item $Archive -Force
    }
    if (Test-Path $ChecksumFile) {
        Remove-Item $ChecksumFile -Force
    }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
