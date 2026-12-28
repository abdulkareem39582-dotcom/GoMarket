import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const backupScript = await readFile(
  new URL("../scripts/backup-storage.ps1", import.meta.url),
  "utf8",
);
const databaseBackupScript = await readFile(
  new URL("../scripts/backup-local.ps1", import.meta.url),
  "utf8",
);

test("each database backup run uses a unique work directory and archive name", () => {
  assert.match(databaseBackupScript, /\$Stamp = "\$\(Get-Date -Format 'yyyyMMdd-HHmmss'\)-\$\(\[Guid\]::NewGuid\(\)\.ToString\('N'\)\.Substring\(0, 8\)\)"/);
  assert.match(databaseBackupScript, /gomarket-backup-\$Stamp/);
  assert.match(databaseBackupScript, /gomarket-db-\$Stamp\.7z/);
});

test("database backup verifies its encrypted archive and writes a SHA-256 sidecar", () => {
  assert.match(databaseBackupScript, /BACKUP-MANIFEST\.txt/);
  assert.match(databaseBackupScript, /Invoke-Checked \$SevenZipPath @\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(databaseBackupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(databaseBackupScript, /Set-Content -Path \$ChecksumFile -Encoding ASCII/);
  assert.match(databaseBackupScript, /catch \{/);
  assert.match(databaseBackupScript, /Remove-Item \$ChecksumFile -Force/);
});

test("database backup preflights Docker before remote exports", () => {
  assert.match(databaseBackupScript, /Assert-Command "docker"/);
  assert.match(databaseBackupScript, /Invoke-Checked "docker" @\("info", "--format", "\{\{\.ServerVersion\}\}"\)/);
});

test("database backup requires an explicit validated target project ref", () => {
  assert.match(databaseBackupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(databaseBackupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.match(databaseBackupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(databaseBackupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(databaseBackupScript, /if \(\$PruneOlderBackups\)\s*\{[\s\S]*Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force/);
  assert.match(databaseBackupScript, /Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(databaseBackupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("Storage backup requires an explicit validated project ref", () => {
  assert.match(backupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(backupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.match(backupScript, /--remote=\$ProjectRef/);
});

test("Storage backup covers every configured GoMarket bucket", () => {
  for (const bucket of [
    "chat-audio",
    "chat-photos",
    "listing-photos",
    "seller-verification",
  ]) {
    assert.ok(backupScript.includes(`"${bucket}"`));
  }
  assert.ok(backupScript.includes('"storage", "cp", "ss:///$Bucket", $Destination'));
  assert.match(backupScript, /"--recursive", "--remote=\$ProjectRef", "--experimental"/);
});

test("Storage backup hashes every object and the encrypted archive", () => {
  assert.match(backupScript, /Get-FileHash -Path \$File\.FullName -Algorithm SHA256/);
  assert.match(backupScript, /OBJECTS-SHA256\.txt/);
  assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(backupScript, /-mhe=on/);
  assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(backupScript, /TrimStart\(\[char\[\]\]@\(\[char\]92, \[char\]47\)\)/);
});

test("database backup manifest explicitly excludes managed Auth and Storage data", () => {
  assert.match(databaseBackupScript, /Auth users, Storage bucket\\/object metadata and Storage object binaries: NOT INCLUDED/);
  assert.match(databaseBackupScript, /Auth\\/Storage managed policies, triggers and project settings: NOT INCLUDED/);
});

test("Storage backup records excluded recovery material and restore status", () => {
  assert.match(backupScript, /Auth users\/configuration and project secrets: NOT INCLUDED/);
  assert.match(backupScript, /Off-site status: NOT UPLOADED/);
  assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED/);
  assert.match(backupScript, /bucket\/object metadata\s*# requires a separate export/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED; requires a separate metadata export/);
});

test("Storage backup retention is opt-in and preserves archive checksums", () => {
  assert.match(backupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(backupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(backupScript, /Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(backupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("failed Storage backup removes incomplete archives and temporary plaintext", () => {
  assert.match(backupScript, /catch \{/);
  assert.match(backupScript, /Remove-Item \$Archive -Force/);
  assert.match(backupScript, /finally \{/);
  assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
});
\)/);
  assert.match(databaseBackupScript, /--remote=\$ProjectRef/);
});

test("database backup retention is opt-in and keeps a validated number of archives", () => {
  assert.match(databaseBackupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(databaseBackupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(databaseBackupScript, /if \(\$PruneOlderBackups\)\s*\{[\s\S]*Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force/);
  assert.match(databaseBackupScript, /Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(databaseBackupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("Storage backup requires an explicit validated project ref", () => {
  assert.match(backupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(backupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.match(backupScript, /--remote=\$ProjectRef/);
});

test("Storage backup covers every configured GoMarket bucket", () => {
  for (const bucket of [
    "chat-audio",
    "chat-photos",
    "listing-photos",
    "seller-verification",
  ]) {
    assert.ok(backupScript.includes(`"${bucket}"`));
  }
  assert.ok(backupScript.includes('"storage", "cp", "ss:///$Bucket", $Destination'));
  assert.match(backupScript, /"--recursive", "--remote=\$ProjectRef", "--experimental"/);
});

test("Storage backup hashes every object and the encrypted archive", () => {
  assert.match(backupScript, /Get-FileHash -Path \$File\.FullName -Algorithm SHA256/);
  assert.match(backupScript, /OBJECTS-SHA256\.txt/);
  assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(backupScript, /-mhe=on/);
  assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(backupScript, /TrimStart\(\[char\[\]\]@\(\[char\]92, \[char\]47\)\)/);
});

test("database backup manifest explicitly excludes managed Auth and Storage data", () => {
  assert.match(databaseBackupScript, /Auth users, Storage bucket\\/object metadata and Storage object binaries: NOT INCLUDED/);
  assert.match(databaseBackupScript, /Auth\\/Storage managed policies, triggers and project settings: NOT INCLUDED/);
});

test("Storage backup records excluded recovery material and restore status", () => {
  assert.match(backupScript, /Auth users\/configuration and project secrets: NOT INCLUDED/);
  assert.match(backupScript, /Off-site status: NOT UPLOADED/);
  assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED/);
  assert.match(backupScript, /bucket\/object metadata\s*# requires a separate export/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED; requires a separate metadata export/);
});

test("Storage backup retention is opt-in and preserves archive checksums", () => {
  assert.match(backupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(backupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(backupScript, /Select-Object -Skip \$KeepLatestBackups[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(backupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("failed Storage backup removes incomplete archives and temporary plaintext", () => {
  assert.match(backupScript, /catch \{/);
  assert.match(backupScript, /Remove-Item \$Archive -Force/);
  assert.match(backupScript, /finally \{/);
  assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
});
