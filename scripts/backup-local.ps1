param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-z0-9]{20}$')]
    [string]$ProjectRef,
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9-]{7,63}$')]
    [string]$BackupSetId,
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
#
# IMPORTANT: Supabase CLI excludes the managed auth and storage schemas.
# Auth users and Storage objects are NOT included in this database archive.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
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
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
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

    # Supabase db dump intentionally excludes the managed storage schema.
    # Export bucket and object rows separately through a read-only SQL query.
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
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql, storage-metadata.json",
        "Storage bucket/object metadata and per-object custom metadata: INCLUDED in storage-metadata.json",
        "Storage metadata may contain object names, owner IDs and custom metadata; restrict archive access",
        "Auth users and Storage object binaries: NOT INCLUDED in this database archive",
        "Auth/Storage managed policies, triggers and project settings: NOT INCLUDED",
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

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip $KeepLatestBackups |
            ForEach-Object {
                Remove-Item $_.FullName -Force
                if (Test-Path "$($_.FullName).sha256") {
                    Remove-Item "$($_.FullName).sha256" -Force
                }
            }
    } else {
        Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
    }

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: Auth users and Storage object binaries are not included; Storage metadata is in storage-metadata.json."
}
catch {
    if (Test-Path $Archive) { Remove-Item $Archive -Force }
    if (Test-Path $ChecksumFile) { Remove-Item $ChecksumFile -Force }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
)]
    [string]$BackupSetId,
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
#
# IMPORTANT: Supabase CLI excludes the managed auth and storage schemas.
# Auth users and Storage objects are NOT included in this database archive.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = "$(Get-Date -Format 'yyyyMMdd-HHmmss')-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"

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
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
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

    # Supabase db dump intentionally excludes the managed storage schema.
    # Export bucket and object rows separately through a read-only SQL query.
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
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql, storage-metadata.json",
        "Storage bucket/object metadata and per-object custom metadata: INCLUDED in storage-metadata.json",
        "Storage metadata may contain object names, owner IDs and custom metadata; restrict archive access",
        "Auth users and Storage object binaries: NOT INCLUDED in this database archive",
        "Auth/Storage managed policies, triggers and project settings: NOT INCLUDED",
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

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip $KeepLatestBackups |
            ForEach-Object {
                Remove-Item $_.FullName -Force
                if (Test-Path "$($_.FullName).sha256") {
                    Remove-Item "$($_.FullName).sha256" -Force
                }
            }
    } else {
        Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
    }

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: Auth users and Storage object binaries are not included; Storage metadata is in storage-metadata.json."
}
catch {
    if (Test-Path $Archive) { Remove-Item $Archive -Force }
    if (Test-Path $ChecksumFile) { Remove-Item $ChecksumFile -Force }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
)]
    [string]$BackupSetId,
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
#
# IMPORTANT: Supabase CLI excludes the managed auth and storage schemas.
# Auth users and Storage objects are NOT included in this database archive.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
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
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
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

    # Supabase db dump intentionally excludes the managed storage schema.
    # Export bucket and object rows separately through a read-only SQL query.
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
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql, storage-metadata.json",
        "Storage bucket/object metadata and per-object custom metadata: INCLUDED in storage-metadata.json",
        "Storage metadata may contain object names, owner IDs and custom metadata; restrict archive access",
        "Auth users and Storage object binaries: NOT INCLUDED in this database archive",
        "Auth/Storage managed policies, triggers and project settings: NOT INCLUDED",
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

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip $KeepLatestBackups |
            ForEach-Object {
                Remove-Item $_.FullName -Force
                if (Test-Path "$($_.FullName).sha256") {
                    Remove-Item "$($_.FullName).sha256" -Force
                }
            }
    } else {
        Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
    }

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: Auth users and Storage object binaries are not included; Storage metadata is in storage-metadata.json."
}
catch {
    if (Test-Path $Archive) { Remove-Item $Archive -Force }
    if (Test-Path $ChecksumFile) { Remove-Item $ChecksumFile -Force }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
)]
    [string]$BackupSetId,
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
#
# IMPORTANT: Supabase CLI excludes the managed auth and storage schemas.
# Auth users and Storage objects are NOT included in this database archive.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = "$(Get-Date -Format 'yyyyMMdd-HHmmss')-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$WorkDir = Join-Path $env:TEMP "gomarket-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-db-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"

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
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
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

    # Supabase db dump intentionally excludes the managed storage schema.
    # Export bucket and object rows separately through a read-only SQL query.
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
        "Created UTC: $([DateTime]::UtcNow.ToString('o'))",
        "Exports: roles.sql, schema.sql, data.sql, storage-metadata.json",
        "Storage bucket/object metadata and per-object custom metadata: INCLUDED in storage-metadata.json",
        "Storage metadata may contain object names, owner IDs and custom metadata; restrict archive access",
        "Auth users and Storage object binaries: NOT INCLUDED in this database archive",
        "Auth/Storage managed policies, triggers and project settings: NOT INCLUDED",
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

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-db-*.7z" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip $KeepLatestBackups |
            ForEach-Object {
                Remove-Item $_.FullName -Force
                if (Test-Path "$($_.FullName).sha256") {
                    Remove-Item "$($_.FullName).sha256" -Force
                }
            }
    } else {
        Write-Host "Retention cleanup skipped. Pass -PruneOlderBackups to remove older archives."
    }

    Write-Host ""
    Write-Host "Encrypted database backup created: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: Auth users and Storage object binaries are not included; Storage metadata is in storage-metadata.json."
}
catch {
    if (Test-Path $Archive) { Remove-Item $Archive -Force }
    if (Test-Path $ChecksumFile) { Remove-Item $ChecksumFile -Force }
    throw
}
finally {
    if (Test-Path $WorkDir) {
        Remove-Item $WorkDir -Recurse -Force
    }
}
