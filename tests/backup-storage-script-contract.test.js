import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const backupScript = await readFile(
  new URL("../scripts/backup-storage.ps1", import.meta.url),
  "utf8",
);

test("each Storage backup run uses a unique work directory and archive name", () => {
  assert.match(backupScript, /\$Stamp = "\$\(Get-Date -Format 'yyyyMMdd-HHmmss'\)-\$\(\[Guid\]::NewGuid\(\)\.ToString\('N'\)\.Substring\(0, 8\)\)"/);
  assert.match(backupScript, /gomarket-storage-backup-\$Stamp/);
  assert.match(backupScript, /gomarket-storage-\$Stamp\.7z/);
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
  assert.match(backupScript, /Hash object binaries only[\s\S]*foreach \(\$Bucket in \$Buckets\)[\s\S]*Get-ChildItem -Path \$BucketRoot -File -Recurse/);
  assert.match(backupScript, /Get-ChildItem -Path \$Destination -File -Recurse -Force/);
  assert.match(backupScript, /Get-ChildItem -Path \$BucketRoot -File -Recurse -Force/);
  assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(backupScript, /-mhe=on/);
  assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
});

test("Storage backup records excluded recovery material and restore status", () => {
  assert.match(backupScript, /Auth users\/configuration and project secrets: NOT INCLUDED/);
  assert.match(backupScript, /Off-site status: NOT UPLOADED/);
  assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: stored in the separate database backup; NOT INCLUDED in this binary-only archive/);
});

test("failed Storage backup removes incomplete archives and temporary plaintext", () => {
  assert.match(backupScript, /catch \{/);
  assert.match(backupScript, /Remove-Item \$Archive -Force/);
  assert.match(backupScript, /finally \{/);
  assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
});
