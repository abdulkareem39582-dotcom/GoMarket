import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);
const adminSource = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

function policyBody(name, table) {
  const marker = 'create policy "' + name.toLowerCase() + '" on public.' + table;
  const start = normalized.indexOf(marker);
  assert.ok(start >= 0, "missing " + table + " evidence policy");
  const end = normalized.indexOf(";", start);
  assert.ok(end > start, "unterminated " + table + " evidence policy");
  return normalized.slice(start, end);
}

for (const [table, policy, rowPredicate] of [
  ["conversations", "Admins can investigate audited reported conversations", "r.conversation_id = conversations.id"],
  ["messages", "Admins can review audited reported chat evidence", "r.conversation_id = messages.conversation_id"],
]) {
  test(table + " evidence access requires same-admin recent audit for a linked report", () => {
    const body = policyBody(policy, table);
    assert.match(body, /to authenticated/);
    assert.match(body, /public.admin_users/);
    assert.match(body, /a.user_id = \(select auth.uid\(\)\)/);
    assert.match(body, /public.user_reports r/);
    assert.match(body, /public.admin_audit_logs audit/);
    assert.ok(body.includes(rowPredicate), "policy must bind the report to this " + table + " row");
    assert.match(body, /audit.report_id = r.id/);
    assert.match(body, /audit.admin_id = \(select auth.uid\(\)\)/);
    assert.match(body, /audit.action = 'report_evidence_viewed'/);
    assert.match(body, /audit.created_at >= now\(\) - interval '10 minutes'/);
  });
}

test("the messages evidence policy is conversation-scoped rather than message-scoped", () => {
  const messages = policyBody("Admins can review audited reported chat evidence", "messages");
  assert.match(messages, /r\.conversation_id = messages\.conversation_id/);
  assert.doesNotMatch(messages, /r\.message_id = messages\.id/);
});



test("admin evidence is audited before reads and history is bounded", () => {
  const start = adminSource.indexOf("async function viewReportEvidence(report)");
  const end = adminSource.indexOf("async function moderateListing(", start);
  assert.ok(start >= 0 && end > start, "could not locate admin evidence handler");
  const handler = adminSource.slice(start, end);
  const audit = handler.indexOf('supabase.rpc("admin_record_report_evidence_view"');
  const conversationRead = handler.indexOf('.from("conversations").select(');
  const messageRead = handler.indexOf('.from("messages").select(');
  assert.ok(audit >= 0 && conversationRead > audit && messageRead > audit,
    "audit must occur before conversation or message content is queried");
  assert.match(handler, /\.limit\(200\)/);
});

test("report evidence audit RPC rejects reports without a conversation before recording access", () => {
  const definitions = [...migration.matchAll(/create or replace function public\\.admin_record_report_evidence_view/gi)];
  assert.equal(definitions.length, 1, "only the final hardened RPC definition should remain");
  const start = definitions[0].index;
  const end = migration.indexOf("$function$;", start);
  assert.ok(end > start, "RPC definition must be complete");
  const rpc = migration.slice(start, end);
  assert.match(rpc, /select \\* into v_report[\\s\\S]*?for update/i);
  assert.match(rpc, /if v_report\\.conversation_id is null then[\\s\\S]*?using errcode = '22023'/i);
  assert.ok(rpc.indexOf("v_report.conversation_id is null") < rpc.indexOf("insert into public.admin_audit_logs"));
});
