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

# GoMarket local encrypted database backup.
# Prerequisites:
#   1. Supabase CLI installed and authenticated (supabase login)
#   2. Supply the exact target project ref with -ProjectRef (no implicit linked-project target).
#   3. 7-Zip installed and available as 7z.exe
#   4. Explicitly pass -AcknowledgeSensitiveDataExport after approving local handling
#      of exported database records, Auth data and Storage metadata; all are highly sensitive.
#
# IMPORTANT: The schema dump excludes managed Auth/Storage table definitions.
# The data-only dump includes managed-schema rows: the pinned Supabase CLI 3.6.0
# local smoke verified a synthetic auth.users row and Storage bucket/object rows.
# storage-metadata.json is a separate read-only inventory; Storage binaries are
# handled by backup-storage.ps1. The two-stack local smoke verifies a synthetic TOTP factor, GoTrue password/refresh/MFA recovery and PostgREST authorization.
# Hosted/production-derived recovery, managed schema definitions, custom policies/triggers and project settings remain separate recovery items.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$ProjectRef-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$ProjectRef-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
$BackupCompleted = $false
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
}
if (Test-Path $WorkDir) {
    throw "Temporary backup workspace already exists: $WorkDir. Inspect and securely remove it manually before retrying; stale plaintext will never be reused."
}
if (-not $AcknowledgeSensitiveDataExport) {
    throw "This export contains sensitive database records, Auth data and Storage metadata. Rerun with -AcknowledgeSensitiveDataExport only after approving secure local handling."
}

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
function Invoke-CheckedToFile($Exe, [string[]]$Arguments, $OutputPath) {
    $Output = & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed with exit code $LASTEXITCODE : $Exe"
    }
    if ($null -eq $Output -or [string]::IsNullOrWhiteSpace(($Output -join ""))) {
        throw "Command returned empty output; no metadata export will be retained."
    }
    $Output | Set-Content -Path $OutputPath -Encoding UTF8
    try {
        $null = Get-Content -Raw -Path $OutputPath | ConvertFrom-Json -ErrorAction Stop
    } catch {
        throw "Metadata export is not valid JSON: $OutputPath"
    }
}

Assert-Command "supabase"
$SupabaseVersionOutput = & supabase --version
if ($LASTEXITCODE -ne 0) {
    throw "Could not determine the Supabase CLI version; no backup will be started."
}
$SupabaseVersion = ($SupabaseVersionOutput -join " ").Trim()
if ($SupabaseVersion -notmatch '(^|[^0-9])3\.6\.0([^0-9]|$)') {
    throw "Backup export contract is verified against Supabase CLI 3.6.0 only. Found '$SupabaseVersion'. Run the disposable CLI export smoke and update the contract before using another version."
}
Assert-Command "docker"
# Supabase CLI runs pg_dump in a Docker container; fail before creating
# backup folders or starting remote exports when the Docker daemon is unavailable.
Invoke-Checked "docker" @("info", "--format", "{{.ServerVersion}}")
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
    Write-Host "Exporting database roles..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "roles.sql"), "--role-only")

    Write-Host "Exporting database schema..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "schema.sql"))

    Write-Host "Exporting database records..."
    Invoke-Checked "supabase" @("db", "dump", "--remote=$ProjectRef", "--file", (Join-Path $WorkDir "data.sql"), "--use-copy", "--data-only", "-x", "storage.buckets_vectors", "-x", "storage.vector_indexes")

    foreach ($File in @("roles.sql", "schema.sql", "data.sql")) {
        $Path = Join-Path $WorkDir $File
        if (-not (Test-Path $Path) -or (Get-Item $Path).Length -eq 0) {
            throw "Expected export '$File' is missing or empty. No archive was created."
        }
    }

    # The schema dump omits managed Auth/Storage table definitions; the pinned
    # CLI 3.6.0 local smoke verified auth.users and Storage rows in data-only
    # output. Inventory Storage metadata separately as a second read-only check.
    $StorageMetadataQuery = @"
select jsonb_build_object(
    'buckets', coalesce(
        (select jsonb_agg(to_jsonb(bucket_row) order by bucket_row.id)
         from storage.buckets as bucket_row),
        '[]'::jsonb
    ),
    'objects', coalesce(
        (select jsonb_agg(to_jsonb(object_row) order by object_row.bucket_id, object_row.name)
         from storage.objects as object_row),
        '[]'::jsonb
    )
) as storage_metadata;
"@
    $StorageMetadataPath = Join-Path $WorkDir "storage-metadata.json"
    Invoke-CheckedToFile -Exe "supabase" -Arguments @(
        "db", "query", "--remote=$ProjectRef", "--read-only", "--output", "json", $StorageMetadataQuery
    ) -OutputPath $StorageMetadataPath
    if (-not (Test-Path $StorageMetadataPath) -or (Get-Item $StorageMetadataPath).Length -eq 0) {
        throw "Storage metadata export is missing or empty."
    }

    $Manifest = @(
        "GoMarket local encrypted database backup",
        "Project ref: $ProjectRef",
        "Backup set ID: $BackupSetId",
        "Supabase CLI version: $SupabaseVersion",
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql, storage-metadata.json",
        "Auth data: INCLUDED in data.sql; pinned CLI 3.6.0 two-stack local restore verified auth.users/encrypted_password, identities, sessions, refresh_tokens and verified mfa_factors; GoTrue password sign-in, refresh-token exchange, TOTP challenge/verify and PostgREST authorization passed locally; hosted/production-derived restore remains unverified; highly sensitive",
        "Storage bucket/object metadata: INCLUDED in data.sql (verified by local CLI smoke) and separately inventoried in storage-metadata.json",
        "Storage object binaries: NOT INCLUDED in this database archive; use the separate Storage binary archive",
        "Auth/Storage managed schema definitions, custom policies/triggers, and project settings: NOT INCLUDED",
        "Auth and Storage data may contain password hashes, MFA secrets, refresh tokens, object names, owner identifiers and custom metadata; restrict archive access. Local GoTrue/PostgREST password, refresh-token and MFA recovery passed; verify the actual hosted `backup-storage.ps1` archive extraction/restore and hosted/production-derived recovery before claiming full recoverability; synthetic local encrypted 7z extraction and Storage API restore passed.",
        "Off-site status: NOT UPLOADED",
        "Restore status: NOT RESTORE-TESTED"
    )
    $Manifest | Set-Content -Path (Join-Path $WorkDir "BACKUP-MANIFEST.txt") -Encoding UTF8

    Write-Host ""
    Write-Host "7-Zip will prompt you for an encryption password."
    Write-Host "Keep this password separately; without it, the backup cannot be opened."
    Invoke-Checked $SevenZipPath @("a", "-t7z", "-mhe=on", "-p", $Archive, (Join-Path $WorkDir "*"))

    if (-not (Test-Path $Archive) -or (Get-Item $Archive).Length -eq 0) {
        throw "Encrypted archive was not created."
    }

    Write-Host "Testing archive integrity. 7-Zip will prompt for the same password again."
    Invoke-Checked $SevenZipPath @("t", "-t7z", "-p", $Archive)

    $Hash = Get-FileHash -Path $Archive -Algorithm SHA256
    "$($Hash.Hash)  $(Split-Path $Archive -Leaf)" | Set-Content -Path $ChecksumFile -Encoding ASCII
    $BackupCompleted = $true

    try {
    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-$ProjectRef-*.7z" -File |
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

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: The CLI data-only dump includes managed Auth/Storage rows as verified by the pinned CLI 3.6.0 local smoke; one verified synthetic TOTP factor and a two-stack local GoTrue/PostgREST restore also passed. Hosted/production-derived recovery remains unverified. Managed schema definitions/settings, custom auth/storage policies/triggers and encrypted Storage archive extraction/restore require separate recovery; a synthetic encrypted 7z archive extraction, per-object hash and Storage API restore passed locally."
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
