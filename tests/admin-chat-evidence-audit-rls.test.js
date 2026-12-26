import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219012443_gate_admin_chat_evidence_reads_by_audit.sql", import.meta.url),
  "utf8",
);
const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("admin chat evidence read policies require an admin evidence audit for the same conversation", () => {
  assert.match(normalized, /admins can investigate audited reported conversations/);
  assert.match(normalized, /admins can review audited reported chat evidence/);
  assert.match(normalized, /audit\.action = 'report_evidence_viewed'/);
  assert.match(normalized, /audit\.admin_id = \(select auth\.uid\(\)\)/);
  assert.match(normalized, /r\.conversation_id = conversations\.id/);
  assert.match(normalized, /r\.conversation_id = messages\.conversation_id/);
  assert.match(normalized, /interval '10 minutes'/);
});

test("admin dashboard audits evidence access before fetching conversation and messages", () => {
  const audit = admin.indexOf('supabase.rpc("admin_record_report_evidence_view"');
  const conversation = admin.indexOf('.from("conversations")', audit);
  const messages = admin.indexOf('.from("messages")', conversation);
  assert.ok(audit >= 0 && conversation > audit && messages > conversation);
});
