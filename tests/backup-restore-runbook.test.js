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
    "synthetic `auth.users` row",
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

test("backup runbook states exactly what the pinned CLI Auth smoke verifies", () => {
  assert.ok(runbook.includes("pinned GoMarket Supabase CLI 3.6.0 smoke"));
  assert.ok(runbook.includes("verifies a synthetic `auth.users` row"));
  assert.ok(runbook.includes("verified TOTP `auth.mfa_factors` row"));
  assert.ok(runbook.includes("remote CLI export behavior against a hosted source"));
  assert.ok(runbook.includes("Latest PR-head CI run [52429458930]"));
  assert.ok(runbook.includes("two-stack local restore rehearsal"));
  assert.ok(runbook.includes("52429458930"));
  assert.ok(runbook.includes("pre-backup refresh-token exchange"));
  assert.ok(runbook.includes("object binaries"));
  assert.ok(runbook.includes("Storage API"));
  assert.ok(runbook.includes("byte-for-byte"));
  assert.ok(runbook.includes("actual `backup-storage.ps1` remote export"));
  assert.ok(runbook.includes("synthetic encrypted 7z archive"));
  assert.ok(!runbook.includes("`data.sql` does **not** contain Auth users"));
});
