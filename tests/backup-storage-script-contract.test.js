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
const ciWorkflow = await readFile(
  new URL("../.github/workflows/ci.yml", import.meta.url),
  "utf8",
);
const cliDumpSmoke = await readFile(
  new URL("../scripts/ci/supabase-cli-data-dump-smoke.sh", import.meta.url),
  "utf8",
);
const authSmokeWorkflow = await readFile(
  new URL("../.github/workflows/supabase-auth-signed-jwt-smoke.yml", import.meta.url),
  "utf8",
);
const authSmokeScript = await readFile(
  new URL("../scripts/ci/admin-rpc-signed-jwt-smoke.mjs", import.meta.url),
  "utf8",
);
const authRestoreRuntimeSmoke = await readFile(
  new URL("../scripts/ci/auth-restore-runtime-smoke.mjs", import.meta.url),
  "utf8",
);

test("sensitive local backup archives remain excluded from Git tracking", async () => {
  const gitignore = await readFile(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(gitignore, /^backups\/$/m);
  assert.doesNotMatch(gitignore, /^!backups\//m);
  assert.match(databaseBackupScript, /Join-Path \(Get-Location\) "backups"/);
  assert.match(backupScript, /Join-Path \(Get-Location\) "backups"/);
});

test("both backup scripts fail closed unless the CLI version matches the verified dump contract", () => {
  for (const script of [databaseBackupScript, backupScript]) {
    assert.ok(script.includes("supabase --version"));
    assert.ok(script.includes("$SupabaseVersion -notmatch '(^|[^0-9])3\\.6\\.0([^0-9]|$)'"));
    assert.ok(script.includes("Supabase CLI version: $SupabaseVersion"));
  }
});

test("database backup preflights Docker before remote exports", () => {
  assert.match(databaseBackupScript, /Assert-Command "docker"/);
  assert.match(databaseBackupScript, /Invoke-Checked "docker" @\("info", "--format", "\{\{\.ServerVersion\}\}"\)/);
});

test("database backup requires an explicit validated target project ref", () => {
  assert.match(databaseBackupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(databaseBackupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.equal(databaseBackupScript.split("\n").filter(line => line.includes('Invoke-Checked "supabase"') && line.includes("--remote=$ProjectRef")).length, 3);
});

test("database backup exports Storage metadata separately through a read-only query", () => {
  assert.match(databaseBackupScript, /Invoke-CheckedToFile/);
  assert.match(databaseBackupScript, /storage\.buckets/);
  assert.match(databaseBackupScript, /storage\.objects/);
  assert.match(databaseBackupScript, /--read-only/);
  assert.match(databaseBackupScript, /storage-metadata\.json/);
  assert.match(databaseBackupScript, /ConvertFrom-Json/);
});

test("database backup verifies its encrypted archive and writes a SHA-256 sidecar", () => {
  assert.match(databaseBackupScript, /BACKUP-MANIFEST\.txt/);
  assert.match(databaseBackupScript, /Invoke-Checked \$SevenZipPath @\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(databaseBackupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(databaseBackupScript, /Set-Content -Path \$ChecksumFile -Encoding ASCII/);
  assert.match(databaseBackupScript, /catch \{/);
  assert.match(databaseBackupScript, /Remove-Item \$ChecksumFile -Force/);
});

test("database backup retention is opt-in and keeps a validated number of archives", () => {
  assert.match(databaseBackupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(databaseBackupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(databaseBackupScript, /if \(\$PruneOlderBackups\)\s*\{[\s\S]*Select-Object -Skip \(\$KeepLatestBackups - 1\)[\s\S]*Remove-Item \$_.FullName -Force/);
  assert.match(databaseBackupScript, /Select-Object -Skip \(\$KeepLatestBackups - 1\)[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(databaseBackupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("Storage backup requires an explicit validated project ref", () => {
  assert.match(backupScript, /Parameter\(Mandatory = \$true\)/);
  assert.match(backupScript, /ValidatePattern\('\^\[a-z0-9\]\{20\}\$'\)/);
  assert.match(backupScript, /--remote=\$ProjectRef/);
});

test("Storage backup covers every configured GoMarket bucket", () => {
  for (const bucket of ["chat-audio", "chat-photos", "listing-photos", "seller-verification"]) {
    assert.ok(backupScript.includes('"' + bucket + '"'));
  }
  assert.ok(backupScript.includes('"storage", "cp", "ss:///$Bucket/", $Destination'));
  assert.doesNotMatch(backupScript, /"storage", "cp", "ss:\/\/\$Bucket", \$Destination/);
  assert.match(backupScript, /"--recursive", "--remote=\$ProjectRef", "--experimental", "--yes"/);
  const copyIndex = backupScript.indexOf('"storage", "cp"');
  const emptyBucketDirectoryIndex = backupScript.indexOf('New-Item -ItemType Directory -Path $Destination');
  assert.ok(copyIndex >= 0 && emptyBucketDirectoryIndex > copyIndex,
    "create an empty bucket directory only after download; pre-creating the destination nests the bucket twice");
  assert.match(backupScript, /Keep the destination absent: Supabase CLI nests a bucket directory/);
});

test("Storage backup hashes every object and the encrypted archive", () => {
  assert.match(backupScript, /Get-FileHash -Path \$File\.FullName -Algorithm SHA256/);
  assert.match(backupScript, /OBJECTS-SHA256\.txt/);
  assert.match(backupScript, /Get-FileHash -Path \$Archive -Algorithm SHA256/);
  assert.match(backupScript, /-mhe=on/);
  assert.match(backupScript, /@\("t", "-t7z", "-p", \$Archive\)/);
  assert.match(backupScript, /TrimStart\(\[char\[\]\]@\(\[char\]92, \[char\]47\)\)/);
});

test("database backup manifest identifies sensitive Auth and Storage data correctly", () => {
  assert.match(backupScript, /pinned CLI 3\.6\.0 two-stack local restore verifies synthetic auth\.users\/encrypted_password/);
  assert.match(databaseBackupScript, /Storage bucket\/object metadata: INCLUDED in data\.sql \(verified by local CLI smoke\) and separately inventoried in storage-metadata\.json/);
  assert.match(databaseBackupScript, /Storage object binaries: NOT INCLUDED in this database archive/);
  assert.match(databaseBackupScript, /Auth\/Storage managed schema definitions, custom policies\/triggers, and project settings: NOT INCLUDED/);
  assert.match(databaseBackupScript, /Auth and Storage data may contain password hashes, MFA secrets, refresh tokens, object names, owner identifiers and custom metadata; restrict archive access\. Local GoTrue\/PostgREST password, refresh-token and MFA recovery passed; verify the actual hosted `backup-storage\.ps1` archive extraction\/restore and hosted\/production-derived recovery before claiming full recoverability; synthetic local encrypted 7z extraction and Storage API restore passed\./);
});

test("Storage backup records excluded recovery material and restore status", () => {
  assert.match(backupScript, /pinned CLI 3\.6\.0 two-stack local restore verifies synthetic auth\.users\/encrypted_password/);
  assert.match(backupScript, /Off-site status: NOT UPLOADED/);
  assert.match(backupScript, /Restore status: NOT RESTORE-TESTED/);
  assert.match(backupScript, /Bucket\/object metadata and per-object custom metadata: NOT INCLUDED in this binary-only archive; included in data\.sql per local CLI smoke and separately inventoried in storage-metadata\.json/);
  assert.match(backupScript, /pinned CLI 3\.6\.0 two-stack local restore verifies synthetic auth\.users\/encrypted_password/);
  assert.ok(backupScript.includes("the database data.sql contains synthetic auth.users/encrypted_password, identities, sessions, refresh_tokens and one verified TOTP MFA-factor row verified by the pinned CLI 3.6.0 two-stack local restore."));
});

test("Storage backup retention is opt-in and preserves archive checksums", () => {
  assert.match(backupScript, /\[switch\]\$PruneOlderBackups/);
  assert.match(backupScript, /\[ValidateRange\(1, 365\)\]\s*\[int\]\$KeepLatestBackups\s*=\s*14/);
  assert.match(backupScript, /Select-Object -Skip \(\$KeepLatestBackups - 1\)[\s\S]*Remove-Item \$_.FullName -Force[\s\S]*\.sha256[\s\S]*Remove-Item/);
  assert.match(backupScript, /Retention cleanup skipped\. Pass -PruneOlderBackups/);
});

test("failed Storage backup removes incomplete archives and temporary plaintext", () => {
  assert.match(backupScript, /catch \{/);
  assert.match(backupScript, /Remove-Item \$Archive -Force/);
  assert.match(backupScript, /finally \{/);
  assert.match(backupScript, /Remove-Item \$WorkDir -Recurse -Force/);
});


test("database and Storage backup scripts require the same safe backup-set identifier", () => {
  for (const script of [databaseBackupScript, backupScript]) {
    assert.match(script, /Parameter\(Mandatory = \$true\)[\s\S]*?ValidatePattern\('\^\[A-Za-z0-9\]\[A-Za-z0-9-\]\{7,63\}\$'\)[\s\S]*?\[string\]\$BackupSetId/);
    assert.match(script, /\$Stamp = \$BackupSetId/);
    assert.match(script, /Backup set ID: \$BackupSetId/);
    assert.match(script, /already exists\. Choose a new BackupSetId/);
  }
  assert.match(databaseBackupScript, /gomarket-db-\$ProjectRef-\$Stamp\.7z/);
  assert.match(databaseBackupScript, /-Filter "gomarket-db-\$ProjectRef-\*\.7z"/);
  assert.match(backupScript, /gomarket-storage-\$ProjectRef-\$Stamp\.7z/);
  assert.match(backupScript, /-Filter "gomarket-storage-\$ProjectRef-\*\.7z"/);
});

test("database and Storage backup scripts contain one complete cleanup-protected body", () => {
  for (const script of [databaseBackupScript, backupScript]) {
    assert.equal((script.match(/^# GoMarket .* backup\.$/gm) || []).length, 1);
    assert.equal((script.match(/^param\($/gm) || []).length, 1);
    assert.equal((script.match(/^finally \{$/gm) || []).length, 1);
    assert.doesNotMatch(script, /^\)\]$/m);
    assert.match(script.trimEnd(), /\n\}$/);
  }
});


test("CI parses backup PowerShell scripts with the native PowerShell AST parser", () => {
  assert.match(ciWorkflow, /Validate backup PowerShell script syntax/);
  assert.match(ciWorkflow, /shell: pwsh/);
  assert.match(ciWorkflow, /System\.Management\.Automation\.Language\.Parser\]::ParseFile/);
  assert.match(ciWorkflow, /backup-local\.ps1/);
  assert.match(ciWorkflow, /backup-storage\.ps1/);
});

test("database and Storage backups require explicit acknowledgement before remote data export", () => {
  for (const script of [databaseBackupScript, backupScript]) {
    assert.match(script, /\[Parameter\(Mandatory = \$true\)\]\s*\[switch\]\$AcknowledgeSensitiveDataExport/);
    assert.match(script, /if \(-not \$AcknowledgeSensitiveDataExport\)\s*\{[\s\S]*throw /);
    const gate = script.indexOf("if (-not $AcknowledgeSensitiveDataExport)");
    const firstRemote = script.search(/Invoke-Checked "supabase"|storage", "cp"/);
    assert.ok(gate >= 0 && firstRemote > gate, "sensitive export acknowledgement must precede every remote export");
  }
});

test("backup scripts never reuse stale temporary plaintext workspaces", () => {
  for (const script of [databaseBackupScript, backupScript]) {
    assert.match(script, /\$WorkDir = Join-Path \$env:TEMP "[^"]*\$ProjectRef-\$Stamp"/);
    assert.match(script, /if \(Test-Path \$WorkDir\)\s*\{\s*throw "[^"]*stale plaintext will never be reused\./);
    assert.match(script, /New-Item -ItemType Directory -Path \$WorkDir/);
    assert.doesNotMatch(script, /New-Item -ItemType Directory -Force -Path \$WorkDir/);
  }
});

test("pinned Supabase CLI data-dump smoke verifies Auth identity, session, refresh token and password hash rows", () => {
  for (const token of [
    "auth.users",
    "encrypted_password",
    "auth.identities",
    "auth.sessions",
    "auth.refresh_tokens",
    "auth.mfa_factors",
    "AUTH_MFA_FACTOR_ID",
    "AUTH_PASSWORD_HASH",
    "AUTH_IDENTITY_ID",
    "AUTH_SESSION_ID",
    "AUTH_REFRESH_TOKEN_ID",
  ]) assert.ok(cliDumpSmoke.includes(token), "missing Auth dump coverage assertion: " + token);
  assert.match(cliDumpSmoke, /PASS: Supabase CLI data-only dump includes synthetic auth\.users/);
  assert.match(cliDumpSmoke, /auth\.mfa_factors/);
});

test("local Auth smoke explicitly enables TOTP enrollment and verification", () => {
  assert.match(authSmokeWorkflow, /"mfa":\s*\{\s*"totp":\s*\{\s*"enroll_enabled": true,\s*"verify_enabled": true/);
  assert.match(cliDumpSmoke, /auth\.mfa_factors/);
  assert.match(cliDumpSmoke, /AUTH_MFA_FACTOR_ID/);
});

test("disposable CLI export restores into a second Supabase stack and verifies GoTrue/PostgREST runtime", () => {
  for (const token of [
    "supabase stack --help",
    "supabase start --stack restore --runtime native",
    "supabase status --stack restore --output-format json",
    "RESTORE_DB_URL",
    "RESTORE_API_URL",
    "RESTORE_ANON_KEY",
    "RESTORE_SERVICE_ROLE_KEY",
    "privileges.sql",
    "--file \"$WORK_DIR/roles.sql\"",
    "--file \"$WORK_DIR/schema.sql\"",
    "--file \"$WORK_DIR/data.sql\"",
    "session_replication_role = replica",
    "status = 'verified'",
    "auth.users",
    "auth.identities",
    "auth.sessions",
    "auth.refresh_tokens",
    "auth.mfa_factors",
    "storage.objects",
    "auth-restore-runtime-smoke.mjs",
    "supabase stop --stack restore",
    "x-upsert: true",
    "7z a -t7z -mhe=on",
    "7z t -t7z",
    "7z x -t7z",
    "sha256sum -c OBJECTS-SHA256.txt",
    "STORAGE-BACKUP-MANIFEST.txt",
    "sha256sum \"$ARCHIVE\" > \"$ARCHIVE.sha256\"",
    "sha256sum -c \"$ARCHIVE.sha256\"",
    "ARCHIVE_PASSWORD",
    "cmp \"$WORK_DIR/object.txt\" \"$WORK_DIR/target-object-restored.txt\"",
  ]) assert.ok(cliDumpSmoke.includes(token), "missing isolated runtime restore contract: " + token);
  assert.match(cliDumpSmoke, /Clean Supabase target contains the restored Auth user/);
  assert.match(cliDumpSmoke, /Synthetic encrypted 7z Storage archive rejected passwordless listing/);
  assert.match(authSmokeWorkflow, /postgresql-client jq 7zip/);
  assert.match(authSmokeWorkflow, /AUTH_RESTORE_FIXTURE_FILE:/);
  assert.match(authSmokeWorkflow, /scripts\/ci\/auth-restore-runtime-smoke\.mjs/);
});

test("source Auth smoke verifies TOTP and writes only an ephemeral restore fixture", () => {
  assert.match(authSmokeScript, /\/challenge/);
  assert.match(authSmokeScript, /\/verify/);
  assert.match(authSmokeScript, /totpCode\(mfaEnrollment\.data\.totp\.secret\)/);
  assert.match(authSmokeScript, /writeFileSync\(fixturePath/);
  assert.match(authSmokeScript, /mode: 0o600/);
  assert.match(cliDumpSmoke, /rm -f "\$AUTH_RESTORE_FIXTURE_FILE"/);
});

test("restored Auth runtime smoke proves refresh, password, MFA and PostgREST flows", () => {
  for (const token of [
    "grant_type=refresh_token",
    "grant_type=password",
    "fixture.refreshToken",
    "fixture.password",
    "fixture.factorId",
    "fixture.totpSecret",
    "claims.aal === 'aal2'",
    "/rest/v1/admin_users",
  ]) assert.ok(authRestoreRuntimeSmoke.includes(token), "missing restored Auth runtime assertion: " + token);
});

test("retention cleanup failures never delete a newly verified database or Storage backup", () => {
  assert.equal(
    (backupScript.match(/Backup archive and checksum are complete; retention cleanup failed/g) || []).length,
    1,
    "Storage retention cleanup should have one isolated warning handler, not nested duplicate catches",
  );
  for (const script of [databaseBackupScript, backupScript]) {
    assert.match(script, /\$BackupCompleted = \$false/);
    assert.match(script, /\$BackupCompleted = \$true/);
    assert.match(script, /Where-Object \{ -not \[string\]::Equals\(\$_.FullName, \$Archive, \[System\.StringComparison\]::OrdinalIgnoreCase\) \}/);
    assert.match(script, /Get-ChildItem \$BackupRoot -Filter "gomarket-[^"]+" -File\s*\|\s*Where-Object \{ -not \[string\]::Equals\(\$_.FullName, \$Archive, \[System\.StringComparison\]::OrdinalIgnoreCase\) \}\s*\|\s*Sort-Object LastWriteTime -Descending\s*\|\s*Select-Object -Skip \(\$KeepLatestBackups - 1\)/);
    assert.match(script, /try \{[\s\S]*if \(\$PruneOlderBackups\)[\s\S]*catch \{[\s\S]*retention cleanup failed/);
    assert.match(script, /catch \{[\s\S]*if \(-not \$BackupCompleted\)[\s\S]*Remove-Item \$Archive -Force[\s\S]*Remove-Item \$ChecksumFile -Force/);
    assert.match(script, /A verified backup exists at \$Archive/);
  }
});
