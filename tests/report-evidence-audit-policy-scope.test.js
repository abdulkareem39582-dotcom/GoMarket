import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);
const messagesSource = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
const adminSource = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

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
    assert.match(body, /a.user_id = \\(select auth.uid\\(\\)\\)/);
    assert.match(body, /public.user_reports r/);
    assert.match(body, /public.admin_audit_logs audit/);
    assert.ok(body.includes(rowPredicate), "policy must bind the report to this " + table + " row");
    assert.match(body, /audit.report_id = r.id/);
    assert.match(body, /audit.admin_id = \\(select auth.uid\\(\\)\\)/);
    assert.match(body, /audit.action = 'report_evidence_viewed'/);
    assert.match(body, /audit.created_at >= now\\(\\) - interval '10 minutes'/);
  });
}

test("chat reports are user/conversation-level, not individual-message reports", () => {
  const start = messagesSource.indexOf("async function reportUser()");
  const end = messagesSource.indexOf("async function blockUser()", start);
  assert.ok(start >= 0 && end > start, "could not locate chat user-report handler");
  const handler = messagesSource.slice(start, end);
  assert.match(handler, /conversation_id:\\s*conversationId/);
  assert.doesNotMatch(handler, /message_id/);
});

test("admin evidence access is audited before reading a bounded conversation history", () => {
  const start = adminSource.indexOf("async function viewReportEvidence(report)");
  const end = adminSource.indexOf("async function moderateListing(", start);
  assert.ok(start >= 0 && end > start, "could not locate admin evidence handler");
  const handler = adminSource.slice(start, end);
  const audit = handler.indexOf('supabase.rpc("admin_record_report_evidence_view"');
  const conversationRead = handler.indexOf('.from("conversations").select(');
  const messageRead = handler.indexOf('.from("messages").select(');
  assert.ok(audit >= 0 && conversationRead > audit && messageRead > audit,
    "audit must succeed before conversation or message content is queried");
  assert.match(handler, /\.limit\\(200\\)/);
});

test("the messages evidence policy is conversation-scoped rather than message-scoped", () => {
  const messages = policyBody("Admins can review audited reported chat evidence", "messages");
  assert.match(messages, /r\\.conversation_id = messages\\.conversation_id/);
  assert.doesNotMatch(messages, /r\\.message_id = messages\\.id/);
});
