import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const backupScript = await readFile(
  new URL("../scripts/backup-local.ps1", import.meta.url),
  "utf8",
);

test("each database backup run uses a unique work directory and archive name", () => {
  assert.match(backupScript, /\$Stamp = "\$\(Get-Date -Format 'yyyyMMdd-HHmmss'\)-\$\(\[Guid\]::NewGuid\(\)\.ToString\('N'\)\.Substring\(0, 8\)\)"/);
  assert.match(backupScript, /gomarket-backup-\$Stamp/);
  assert.match(backupScript, /gomarket-db-\$Stamp\.7z/);
});

test("database backup requires an explicit, validated Supabase project ref", () => {
  assert.match(backupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(backupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.match(backupScript, /--remote=\$ProjectRef/);
  assert.match(backupScript, /Assert-Command "docker"/);
  assert.match(backupScript, /Invoke-Checked "docker" @\("info", "--format", "\{\{\.ServerVersion\}\}"\)/);
  assert.ok(backupScript.indexOf('Invoke-Checked "docker"') < backupScript.indexOf('New-Item -ItemType Directory -Force -Path $BackupRoot'));
  assert.match(backupScript, /"storage\.buckets_vectors", "-x", "storage\.vector_indexes", "-x", "storage\.buckets_analytics"/);
  assert.doesNotMatch(backupScript, /supabase link --project-ref/);
});

test("backup validates all exports and records included metadata plus exclusions", () => {
  for (const name of ["roles.sql", "schema.sql", "data.sql"]) {
    assert.ok(backupScript.includes(`"${name}"`));
  }
  assert.match(backupScript, /BACKUP-MANIFEST\.txt/);
  assert.match(backupScript, /data\.sql includes Auth database records and Storage bucket\/object metadata/);
  assert.match(backupScript, /Custom Auth\/Storage policies and triggers are NOT INCLUDED/);
  assert.match(backupScript, /current CLI db pull --remote=<project-ref> \(pg-delta\)/);
  assert.match(backupScript, /Legacy migra\/older CLI may require schema-specific pulls/);
  assert.match(backupScript, /Do not run pulls against production without explicit approval/);
  assert.doesNotMatch(backupScript, /--file.*auth_storage\.sql/);
  assert.match(backupScript, /Not included: Storage object binaries; Auth provider\/site\/SMTP\/CAPTCHA settings; project secrets/);
  assert.match(backupScript, /password hashes, MFA factor secrets and active refresh tokens/);
  assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
  assert.match(backupScript, /Off-site status: NOT UPLOADED/);
});

test("backup verifies encrypted archive integrity and writes a SHA-256 sidecar", () => {
  assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(backupScript, /\.sha256/);
  assert.match(backupScript, /-mhe=on/);
});

test("failed archive validation removes an unverified archive and temporary plaintext", () => {
  assert.match(backupScript, /catch \{/);
  assert.match(backupScript, /Remove-Item \$Archive -Force/);
  assert.match(backupScript, /finally \{/);
  assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
});

test("backup script explicitly warns that it does not create off-site or restore-tested backups", () => {
  assert.match(backupScript, /does NOT upload off-site/);
  assert.match(backupScript, /does NOT prove restoreability/);
  assert.match(backupScript, /Never restore this archive over production/);
});
