import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227130000_restore_message_level_user_reports.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("user reports support message-level evidence with a nullable safe foreign key", () => {
  assert.ok(normalized.includes("add column if not exists message_id uuid"));
  assert.ok(normalized.includes("foreign key (message_id) references public.messages(id) on delete set null"));
  assert.ok(normalized.includes("user_reports_message_id_idx"));
  assert.ok(normalized.includes("user_reports_reporter_message_unique"));
});

test("message reports must reference the reported user's message in the same conversation", () => {
  assert.ok(normalized.includes("message_id is null or exists"));
  assert.ok(normalized.includes("m.id = user_reports.message_id"));
  assert.ok(normalized.includes("m.conversation_id = user_reports.conversation_id"));
  assert.ok(normalized.includes("m.sender_id = user_reports.reported_user_id"));
  assert.ok(normalized.includes("m.sender_id <> (select auth.uid())"));
});

test("reporters can insert only allowed report fields and cannot change or delete reports directly", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.user_reports from public, anon, authenticated"));
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("grant insert (reporter_id, reported_user_id, conversation_id, message_id, reason) on table public.user_reports to authenticated"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|status|created_at)[^)]*\)/);
});

test("user report status transitions and warnings are performed by audited admin RPCs", () => {
  assert.ok(normalized.includes("create or replace function public.admin_update_user_report"));
  assert.ok(normalized.includes("create or replace function public.admin_record_user_warning"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("from public.admin_users a where a.user_id = v_admin_id"));
  assert.ok(normalized.includes("for update"));
  assert.ok(normalized.includes("'report_resolved'"));
  assert.ok(normalized.includes("'report_dismissed'"));
  assert.ok(normalized.includes("'report_marked_reviewing'"));
  assert.ok(normalized.includes("'warning_recorded'"));
  assert.ok(normalized.includes("grant execute on function public.admin_update_user_report(uuid, text) to authenticated"));
  assert.ok(normalized.includes("grant execute on function public.admin_record_user_warning(uuid, text) to authenticated"));
});
