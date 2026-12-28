import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227260000_align_user_report_message_integrity.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

test("user report browser INSERT privileges are reset at table and column level", () => {
  assert.match(normalized, /revoke insert on table public\\.user_reports from public, anon, authenticated/);
  assert.match(normalized, /information_schema\\.column_privileges/);
  assert.match(normalized, /table_name = 'user_reports'/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /revoke insert \\(%i\\) on table public\\.user_reports/);
});

test("only report identity, conversation, reason, and optional message reference are browser writable", () => {
  assert.match(normalized, /grant insert \\(reporter_id, reported_user_id, conversation_id, reason, message_id\\) on table public\\.user_reports to authenticated/);
  assert.doesNotMatch(normalized, /grant insert \\([^)]*\\b(id|status|created_at|updated_at)\\b/);
});
