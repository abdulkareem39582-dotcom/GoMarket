import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227230000_restrict_user_report_insert_columns.sql", import.meta.url),
  "utf8",
);
const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("user report creation is column-scoped to reporter-supplied fields", () => {
  assert.match(normalized, /revoke insert on table public\.user_reports from public, anon, authenticated/);
  assert.match(normalized, /grant insert \(reporter_id, reported_user_id, reason, conversation_id\) on table public\.user_reports to authenticated/);
  assert.match(normalized, /column_name not in \('reporter_id', 'reported_user_id', 'reason', 'conversation_id', 'message_id'\)/);
});

test("system-managed report identity, timestamps and moderation status cannot be supplied by clients", () => {
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /revoke insert \(%i\) on table public\.user_reports/);
  const grants = [...normalized.matchAll(/grant insert \(([^)]*)\) on table public\.user_reports/g)];
  for (const [, columns] of grants) {
    const names = columns.split(",").map(name => name.trim());
    assert.equal(names.some(name => ["id", "created_at", "status"].includes(name)), false);
  }
});

test("optional message-level report permission is preserved only where the column exists", () => {
  assert.match(normalized, /column_name = 'message_id'/);
  assert.match(normalized, /grant insert \(message_id\) on table public\.user_reports to authenticated/);
});

test("the current chat report client submits only the allowed user report fields", () => {
  const start = messages.indexOf('supabase.from("user_reports").insert({');
  assert.ok(start >= 0);
  const end = messages.indexOf("});", start);
  assert.ok(end > start);
  const payload = messages.slice(start, end);
  for (const field of ["reporter_id", "reported_user_id", "conversation_id", "reason"]) {
    assert.ok(payload.includes(field + ":"), "missing report field " + field);
  }
  assert.doesNotMatch(payload, /created_at|status|message_id/);
});

test("migration does not change existing reports or moderation policies", () => {
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(normalized, /update\s+public\.user_reports|delete\s+from\s+public\.user_reports|drop policy|create policy/);
});

test("base user report INSERT follows cleanup and optional message_id grant stays conditional", () => {
  const blocks = [...normalized.matchAll(/\$block\$;/g)].map(match => match.index);
  const reportGrant = normalized.indexOf("grant insert (reporter_id, reported_user_id, reason, conversation_id)");
  const messageGrant = normalized.indexOf("grant insert (message_id)");
  assert.ok(blocks.length >= 2 && reportGrant > blocks[0] && messageGrant > reportGrant && messageGrant < blocks[1]);
  assert.match(normalized, /execute 'grant insert \\(message_id\\) on table public\\.user_reports to authenticated'/);
});
