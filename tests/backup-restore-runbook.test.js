import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const runbook = await readFile(
  new URL("../docs/release/backup-restore-rehearsal-runbook.md", import.meta.url),
  "utf8",
);

test("backup restore runbook prohibits restoring into live GoMarket environments", () => {
  assert.match(runbook, /Never use this procedure against production or the existing staging project/i);
  assert.match(runbook, /isolated non-production target/i);
  assert.match(runbook, /must not be pointed at either live project/i);
  assert.match(runbook, /without explicit approval/i);
});

test("backup restore runbook documents split database and Storage backup contents", () => {
  for (const token of [
    "roles.sql",
    "schema.sql",
    "data.sql",
    "storage-metadata.json",
    "OBJECTS-SHA256.txt",
    "Auth users, identities, MFA factors, sessions, password hashes",
    "Edge Functions",
    "Realtime",
  ]) assert.ok(runbook.includes(token), "missing recovery scope: " + token);
});

test("backup restore runbook requires checksum, archive, SQL and object validation", () => {
  for (const token of [
    "SHA-256",
    "archive-test",
    "psql --single-transaction",
    "session_replication_role",
    "per-object hashes",
    "Buyer, seller, and admin acceptance tests",
  ]) assert.ok(runbook.includes(token), "missing recovery verification: " + token);
});

test("backup restore runbook does not present metadata SQL as a Storage object restore", () => {
  assert.match(runbook, /Do not insert `storage-metadata\.json` directly into Supabase-managed/);
  assert.match(runbook, /supported Supabase Storage transfer workflow/);
  assert.match(runbook, /not an automated restore script/i);
});

test("backup restore runbook requires one shared non-overwriting backup-set ID", () => {
  assert.match(runbook, /same BackupSetId/);
  assert.match(runbook, /-BackupSetId \$BackupSetId/);
  assert.match(runbook, /different BackupSetId values/);
  assert.match(runbook, /refuse to overwrite an existing set ID/);
  assert.match(runbook, /sequential rather than transactionally snapshot-consistent/);
});

test("backup runbook documents the explicit sensitive-export acknowledgement", () => {
  assert.equal((runbook.match(/-AcknowledgeSensitiveDataExport/g) || []).length, 3);
  assert.match(runbook, /Both scripts require the explicit \`-AcknowledgeSensitiveDataExport\` switch/);
  assert.match(runbook, /pre-existing temporary plaintext workspace/);
});

test("backup runbook explicitly identifies Auth records as missing from the CLI dump", () => {
  assert.ok(runbook.includes("Supabase CLI `db dump` excludes the managed `auth` and `storage` schemas"));
  assert.ok(runbook.includes("`data.sql` does **not** contain Auth users"));
  assert.ok(runbook.includes("No Auth-record export or recovery mechanism is implemented"));
  assert.ok(runbook.includes("supported Supabase-managed backup/PITR"));
  assert.ok(!runbook.includes("Auth user/identity/MFA/session records and Storage bucket/object metadata in `data.sql`"));
});
