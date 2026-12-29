param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-z0-9]{20}$')]
    [string]$ProjectRef,
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9-]{7,63}$')]
    [string]$BackupSetId,
    [Parameter(Mandatory = $true)]
    [switch]$AcknowledgeSensitiveDataExport,
    [switch]$PruneOlderBackups,
    [ValidateRange(1, 365)]
    [int]$KeepLatestBackups = 14
)

$ErrorActionPreference = "Stop"

# GoMarket Supabase Storage object backup.
# Usage: .\scripts\backup-storage.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp -BackupSetId gomarket-20261228-preflight-01 -AcknowledgeSensitiveDataExport
# Requires an authenticated Supabase CLI and 7-Zip.
# Explicitly pass -AcknowledgeSensitiveDataExport after approving local handling
# of private chat attachments, seller-verification documents, and listing photos.
#
# The Supabase CLI schema dump excludes managed Auth/Storage table definitions.
# The pinned CLI 3.6.0 two-stack local restore verifies synthetic auth.users/encrypted_password,
# identities, sessions, refresh_tokens and Storage metadata in the data-only dump.
# The database backup also writes a separate storage-metadata.json inventory.
# A synthetic verified TOTP factor, two-stack local GoTrue/PostgREST restore, and encrypted 7z archive extraction/per-object hash/Storage API restore are verified; the actual hosted archive and production-derived restore remain unverified.
# This script preserves Storage object binaries only. Auth records/settings
# and project secrets are NOT INCLUDED in this Storage-binary archive.
# Never restore these objects over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-storage-backup-$ProjectRef-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-storage-$ProjectRef-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
$BackupCompleted = $false
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
}
if (Test-Path $WorkDir) {
    throw "Temporary Storage workspace already exists: $WorkDir. Inspect and securely remove it manually before retrying; stale plaintext will never be reused."
}
if (-not $AcknowledgeSensitiveDataExport) {
    throw "This export downloads private marketplace files. Rerun with -AcknowledgeSensitiveDataExport only after approving secure local handling."
}
$Buckets = @("chat-audio", "chat-photos", "listing-photos", "seller-verification")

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
$SupabaseVersionOutput = & supabase --version
if ($LASTEXITCODE -ne 0) {
    throw "Could not determine the Supabase CLI version; no Storage backup will be started."
}
$SupabaseVersion = ($SupabaseVersionOutput -join " ").Trim()
if ($SupabaseVersion -notmatch '(^|[^0-9])3\.6\.0([^0-9]|$)') {
    throw "Storage transfer contract is verified against Supabase CLI 3.6.0 only. Found '$SupabaseVersion'. Run the disposable CLI export/Storage smoke and update the contract before using another version."
}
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
New-Item -ItemType Directory -Path $WorkDir | Out-Null
try {
    $Manifest = [System.Collections.Generic.List[string]]::new()
    $Manifest.Add("GoMarket Supabase Storage object backup")
    $Manifest.Add("Project ref: $ProjectRef")
    $Manifest.Add("Backup set ID: $BackupSetId")
    $Manifest.Add("Supabase CLI version: $SupabaseVersion")
    $Manifest.Add("Created UTC: $([DateTime]::UtcNow.ToString('o'))")
    $Manifest.Add("Buckets: $($Buckets -join ', ')")
    $Manifest.Add("Bucket/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; included in data.sql per local CLI smoke and separately inventoried in storage-metadata.json")
    $Manifest.Add("Auth data: NOT INCLUDED in this Storage-binary archive; the database data.sql contains synthetic auth.users/encrypted_password, identities, sessions, refresh_tokens and one verified TOTP MFA-factor row verified by the pinned CLI 3.6.0 two-stack local restore. GoTrue password sign-in, refresh-token exchange, MFA challenge/verify and PostgREST authorization passed locally; hosted/production-derived restore remains unverified. Auth provider configuration and project secrets are not included.")
    $Manifest.Add("Off-site status: NOT UPLOADED")
    $Manifest.Add("Restore status: NOT RESTORE-TESTED for this hosted archive; synthetic local encrypted 7z extraction, per-object SHA-256 and Storage API restore smoke: PASS")

    foreach ($Bucket in $Buckets) {
        $Destination = Join-Path $WorkDir $Bucket
        Write-Host "Downloading Storage bucket '$Bucket' from project $ProjectRef..."
        # Keep the destination absent: Supabase CLI nests a bucket directory
        # under an existing destination directory during recursive downloads.
        # The trailing slash scopes the source to this exact bucket root.
        Invoke-Checked "supabase" @(
            "storage", "cp", "ss:///$Bucket/", $Destination,
            "--recursive", "--remote=$ProjectRef", "--experimental", "--yes"
        )
        # Preserve an empty bucket directory in the archive when it has no objects.
        if (-not (Test-Path $Destination)) {
            New-Item -ItemType Directory -Path $Destination | Out-Null
        }
        $Files = @(Get-ChildItem -Path $Destination -File -Recurse -Force)
        $Bytes = ($Files | Measure-Object -Property Length -Sum).Sum
        if ($null -eq $Bytes) { $Bytes = 0 }
        $Manifest.Add("Bucket $Bucket : $($Files.Count) files, $Bytes bytes")
    }

    $Manifest | Set-Content -Path (Join-Path $WorkDir "STORAGE-BACKUP-MANIFEST.txt") -Encoding UTF8

    # Hash object binaries only; do not mislabel the backup manifest as an object.
    $HashLines = foreach ($Bucket in $Buckets) {
        $BucketRoot = Join-Path $WorkDir $Bucket
        foreach ($File in Get-ChildItem -Path $BucketRoot -File -Recurse -Force) {
            $Hash = Get-FileHash -Path $File.FullName -Algorithm SHA256
            $Relative = $File.FullName.Substring($WorkDir.Length).TrimStart([char[]]@([char]92, [char]47))
            "$($Hash.Hash)  $Relative"
        }
    }
    $HashLines | Set-Content -Path (Join-Path $WorkDir "OBJECTS-SHA256.txt") -Encoding ASCII

    Write-Host ""
    Write-Host "7-Zip will prompt for an encryption password."
    Write-Host "Keep this password separately; without it, the backup cannot be opened."
    Invoke-Checked $SevenZipPath @("a", "-t7z", "-mhe=on", "-p", $Archive, (Join-Path $WorkDir "*"))

    if (-not (Test-Path $Archive) -or (Get-Item $Archive).Length -eq 0) {
        throw "Encrypted Storage archive was not created."
    }

    Write-Host "Testing archive integrity. 7-Zip will prompt for the same password again."
    Invoke-Checked $SevenZipPath @("t", "-t7z", "-p", $Archive)

    $ArchiveHash = Get-FileHash -Path $Archive -Algorithm SHA256
    "$($ArchiveHash.Hash)  $(Split-Path $Archive -Leaf)" |
        Set-Content -Path $ChecksumFile -Encoding ASCII
    $BackupCompleted = $true

    Write-Host "Encrypted Storage archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: not off-site; this hosted archive has not been restore-tested. A synthetic local encrypted 7z archive extraction, per-object SHA-256 and Storage API restore smoke passed. Auth provider configuration/project secrets and managed schema definitions require separate recovery; verify this archive against an approved hosted-derived target before claiming full recovery."

    try {
    try {
        if ($PruneOlderBackups) {
            Get-ChildItem $BackupRoot -Filter "gomarket-storage-$ProjectRef-*.7z" -File |
                Where-Object { -not [string]::Equals($_.FullName, $Archive, [System.StringComparison]::OrdinalIgnoreCase) } |
                Sort-Object LastWriteTime -Descending |
                Select-Object -Skip ($KeepLatestBackups - 1) |
                ForEach-Object {
                    Remove-Item $_.FullName -Force
                    if (Test-Path "$($_.FullName).sha256") {
                        Remove-Item "$($_.FullName).sha256" -Force
                    }
                }
        } else {
            Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
        }
    } catch {
        Write-Warning "Backup archive and checksum are complete; retention cleanup failed and was not allowed to remove the new backup: $_"
    }
    } catch {
        Write-Warning "Backup archive and checksum are complete; retention cleanup failed and was not allowed to remove the new backup: $_"
    }
}
catch {
    if (-not $BackupCompleted) {
        if (Test-Path $Archive) { Remove-Item $Archive -Force }
        if (Test-Path $ChecksumFile) { Remove-Item $ChecksumFile -Force }
    } else {
        Write-Warning "A verified backup exists at $Archive; it was preserved despite a later reporting error."
    }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
