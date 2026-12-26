import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227120000_require_audited_admin_chat_evidence_access.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

test("admin chat evidence access requires an explicit audited report-view RPC", () => {
  assert.ok(normalized.includes("create or replace function public.admin_record_report_evidence_view(p_report_id uuid)"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("from public.admin_users a where a.user_id = v_admin_id"));
  assert.ok(normalized.includes("from public.user_reports where id = p_report_id for update"));
  assert.ok(normalized.includes("v_report.conversation_id is null"));
  assert.ok(normalized.includes("'report_evidence_viewed'"));
  assert.ok(normalized.includes("grant execute on function public.admin_record_report_evidence_view(uuid) to authenticated"));
  assert.ok(normalized.includes("revoke all on function public.admin_record_report_evidence_view(uuid) from public, anon, service_role"));
});

test("conversation evidence policy is admin-only, report-linked and time-limited", () => {
  assert.ok(normalized.includes('create policy "admins can investigate audited reported conversations"'));
  assert.ok(normalized.includes("r.conversation_id = conversations.id"));
  assert.ok(normalized.includes("audit.admin_id = (select auth.uid())"));
  assert.ok(normalized.includes("audit.action = 'report_evidence_viewed'"));
  assert.ok(normalized.includes("audit.created_at >= now() - interval '10 minutes'"));
});

test("message evidence policy is admin-only, report-linked and time-limited", () => {
  assert.ok(normalized.includes('create policy "admins can review audited reported chat evidence"'));
  assert.ok(normalized.includes("r.conversation_id = messages.conversation_id"));
  assert.ok(normalized.includes("audit.admin_id = (select auth.uid())"));
  assert.ok(normalized.includes("audit.action = 'report_evidence_viewed'"));
  assert.ok(normalized.includes("audit.created_at >= now() - interval '10 minutes'"));
});
