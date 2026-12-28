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

# GoMarket Supabase Storage object backup.
# Usage: .\scripts\backup-storage.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp -BackupSetId gomarket-20261228-preflight-01
# Requires an authenticated Supabase CLI and 7-Zip.
#
# The Supabase CLI database dump excludes the managed auth and storage schemas.
# This script preserves Storage object binaries only; bucket/object metadata
# is stored in the separate database archive's storage-metadata.json. It does not back up Auth users,
# Auth provider settings, or project secrets, and it does not upload off-site.
# Never restore these objects over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-storage-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-storage-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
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
    $Manifest = [System.Collections.Generic.List[string]]::new()
    $Manifest.Add("GoMarket Supabase Storage object backup")
    $Manifest.Add("Project ref: $ProjectRef")
    $Manifest.Add("Backup set ID: $BackupSetId")
    $Manifest.Add("Created UTC: $([DateTime]::UtcNow.ToString('o'))")
    $Manifest.Add("Buckets: $($Buckets -join ', ')")
    $Manifest.Add("Bucket/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; stored in the database archive's storage-metadata.json")
    $Manifest.Add("Auth users/configuration and project secrets: NOT INCLUDED")
    $Manifest.Add("Off-site status: NOT UPLOADED")
    $Manifest.Add("Restore status: NOT RESTORE-TESTED")

    foreach ($Bucket in $Buckets) {
        $Destination = Join-Path $WorkDir $Bucket
        New-Item -ItemType Directory -Force -Path $Destination | Out-Null
        Write-Host "Downloading Storage bucket '$Bucket' from project $ProjectRef..."
        Invoke-Checked "supabase" @(
            "storage", "cp", "ss:///$Bucket", $Destination,
            "--recursive", "--remote=$ProjectRef", "--experimental", "--yes"
        )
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

    Write-Host "Encrypted Storage archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: not off-site and not restore-tested. Auth settings/users and project secrets require separate recovery."

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-storage-*.7z" -File |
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

# GoMarket Supabase Storage object backup.
# Usage: .\scripts\backup-storage.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp
# Requires an authenticated Supabase CLI and 7-Zip.
#
# The Supabase CLI database dump excludes the managed auth and storage schemas.
# This script preserves Storage object binaries only; bucket/object metadata
# is stored in the separate database archive's storage-metadata.json. It does not back up Auth users,
# Auth provider settings, or project secrets, and it does not upload off-site.
# Never restore these objects over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = "$(Get-Date -Format 'yyyyMMdd-HHmmss')-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$WorkDir = Join-Path $env:TEMP "gomarket-storage-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-storage-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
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
    $Manifest = [System.Collections.Generic.List[string]]::new()
    $Manifest.Add("GoMarket Supabase Storage object backup")
    $Manifest.Add("Project ref: $ProjectRef")
    $Manifest.Add("Created UTC: $([DateTime]::UtcNow.ToString('o'))")
    $Manifest.Add("Buckets: $($Buckets -join ', ')")
    $Manifest.Add("Bucket/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; stored in the database archive's storage-metadata.json")
    $Manifest.Add("Auth users/configuration and project secrets: NOT INCLUDED")
    $Manifest.Add("Off-site status: NOT UPLOADED")
    $Manifest.Add("Restore status: NOT RESTORE-TESTED")

    foreach ($Bucket in $Buckets) {
        $Destination = Join-Path $WorkDir $Bucket
        New-Item -ItemType Directory -Force -Path $Destination | Out-Null
        Write-Host "Downloading Storage bucket '$Bucket' from project $ProjectRef..."
        Invoke-Checked "supabase" @(
            "storage", "cp", "ss:///$Bucket", $Destination,
            "--recursive", "--remote=$ProjectRef", "--experimental", "--yes"
        )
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

    Write-Host "Encrypted Storage archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: not off-site and not restore-tested. Auth settings/users and project secrets require separate recovery."

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-storage-*.7z" -File |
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

# GoMarket Supabase Storage object backup.
# Usage: .\scripts\backup-storage.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp
# Requires an authenticated Supabase CLI and 7-Zip.
#
# The Supabase CLI database dump excludes the managed auth and storage schemas.
# This script preserves Storage object binaries only; bucket/object metadata
# is stored in the separate database archive's storage-metadata.json. It does not back up Auth users,
# Auth provider settings, or project secrets, and it does not upload off-site.
# Never restore these objects over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = $BackupSetId
$WorkDir = Join-Path $env:TEMP "gomarket-storage-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-storage-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
if ((Test-Path $Archive) -or (Test-Path $ChecksumFile)) {
    throw "Backup set '$BackupSetId' already exists. Choose a new BackupSetId; existing archives will not be overwritten."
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
    $Manifest = [System.Collections.Generic.List[string]]::new()
    $Manifest.Add("GoMarket Supabase Storage object backup")
    $Manifest.Add("Project ref: $ProjectRef")
    $Manifest.Add("Created UTC: $([DateTime]::UtcNow.ToString('o'))")
    $Manifest.Add("Buckets: $($Buckets -join ', ')")
    $Manifest.Add("Bucket/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; stored in the database archive's storage-metadata.json")
    $Manifest.Add("Auth users/configuration and project secrets: NOT INCLUDED")
    $Manifest.Add("Off-site status: NOT UPLOADED")
    $Manifest.Add("Restore status: NOT RESTORE-TESTED")

    foreach ($Bucket in $Buckets) {
        $Destination = Join-Path $WorkDir $Bucket
        New-Item -ItemType Directory -Force -Path $Destination | Out-Null
        Write-Host "Downloading Storage bucket '$Bucket' from project $ProjectRef..."
        Invoke-Checked "supabase" @(
            "storage", "cp", "ss:///$Bucket", $Destination,
            "--recursive", "--remote=$ProjectRef", "--experimental", "--yes"
        )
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

    Write-Host "Encrypted Storage archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: not off-site and not restore-tested. Auth settings/users and project secrets require separate recovery."

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-storage-*.7z" -File |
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

# GoMarket Supabase Storage object backup.
# Usage: .\scripts\backup-storage.ps1 -ProjectRef rxfqmhcgdzcyqnaezxfp
# Requires an authenticated Supabase CLI and 7-Zip.
#
# The Supabase CLI database dump excludes the managed auth and storage schemas.
# This script preserves Storage object binaries only; bucket/object metadata
# is stored in the separate database archive's storage-metadata.json. It does not back up Auth users,
# Auth provider settings, or project secrets, and it does not upload off-site.
# Never restore these objects over production during a rehearsal.

$BackupRoot = Join-Path (Get-Location) "backups"
$Stamp = "$(Get-Date -Format 'yyyyMMdd-HHmmss')-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$WorkDir = Join-Path $env:TEMP "gomarket-storage-backup-$Stamp"
$Archive = Join-Path $BackupRoot "gomarket-storage-$Stamp.7z"
$ChecksumFile = "$Archive.sha256"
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
    $Manifest = [System.Collections.Generic.List[string]]::new()
    $Manifest.Add("GoMarket Supabase Storage object backup")
    $Manifest.Add("Project ref: $ProjectRef")
    $Manifest.Add("Created UTC: $([DateTime]::UtcNow.ToString('o'))")
    $Manifest.Add("Buckets: $($Buckets -join ', ')")
    $Manifest.Add("Bucket/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; stored in the database archive's storage-metadata.json")
    $Manifest.Add("Auth users/configuration and project secrets: NOT INCLUDED")
    $Manifest.Add("Off-site status: NOT UPLOADED")
    $Manifest.Add("Restore status: NOT RESTORE-TESTED")

    foreach ($Bucket in $Buckets) {
        $Destination = Join-Path $WorkDir $Bucket
        New-Item -ItemType Directory -Force -Path $Destination | Out-Null
        Write-Host "Downloading Storage bucket '$Bucket' from project $ProjectRef..."
        Invoke-Checked "supabase" @(
            "storage", "cp", "ss:///$Bucket", $Destination,
            "--recursive", "--remote=$ProjectRef", "--experimental", "--yes"
        )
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

    Write-Host "Encrypted Storage archive: $Archive"
    Write-Host "SHA-256 sidecar: $ChecksumFile"
    Write-Host "Reminder: not off-site and not restore-tested. Auth settings/users and project secrets require separate recovery."

    if ($PruneOlderBackups) {
        Get-ChildItem $BackupRoot -Filter "gomarket-storage-*.7z" -File |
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
