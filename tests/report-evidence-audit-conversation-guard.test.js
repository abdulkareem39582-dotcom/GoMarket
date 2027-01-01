import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261229220000_require_chat_evidence_for_report_audit.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("chat-evidence audit RPC rejects reports without a conversation before writing an audit event", () => {
  const start = normalized.indexOf("create or replace function public.admin_record_report_evidence_view(");
  assert.ok(start >= 0, "missing admin evidence-view RPC");
  const end = normalized.indexOf("$function$;", start);
  assert.ok(end > start, "missing function body terminator");
  const body = normalized.slice(start, end);

  const adminCheck = body.indexOf("public.admin_users");
  const reportLookup = body.indexOf("select * into v_report");
  const notFoundCheck = body.indexOf("if not found then");
  const conversationGuard = body.indexOf("if v_report.conversation_id is null then");
  const auditInsert = body.indexOf("insert into public.admin_audit_logs");

  assert.ok(adminCheck >= 0, "admin membership check must remain");
  assert.ok(reportLookup > adminCheck, "report lookup must follow admin authorization");
  assert.ok(notFoundCheck > reportLookup, "missing-report handling must remain");
  assert.ok(conversationGuard > notFoundCheck, "conversation guard must follow report lookup");
  assert.ok(auditInsert > conversationGuard, "audit insert must occur only after conversation validation");
  assert.match(body.slice(conversationGuard, auditInsert), /errcode = '22023'/);
  assert.match(body, /security definer/);
  assert.match(body, /set search_path = ''/);
});
