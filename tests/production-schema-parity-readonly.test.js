import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../supabase/verify-production-schema-parity.readonly.sql", import.meta.url),
  "utf8",
);

test("production schema parity verification remains read-only", () => {
  const executableSql = sql.replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(executableSql, /^\s*with\s+checks\s+as\s*\(/);
  assert.match(executableSql, /\bselect\s+check_name\s*,\s*observed_value\s+from\s+checks/);
  for (const statement of [
    /\binsert\s+into\b/,
    /\bupdate\s+[a-z_]/,
    /\bdelete\s+from\b/,
    /\balter\s+(table|publication|function)\b/,
    /\b(create|drop|truncate)\s+(table|function|trigger|policy|index|publication|schema)\b/,
    /\b(grant|revoke)\b/,
    /\bcall\s+[a-z_]/,
    /\bperform\s+[a-z_]/
  ]) {
    assert.doesNotMatch(executableSql, statement, "the parity script must not mutate a database");
  }
});

test("parity checks cover the critical production release gates", () => {
  for (const check of [
    "user_reports.message_id",
    "messages_read_at_insert_guard",
    "conversations_realtime",
    "admin_rpc_count",
    "admin_record_report_evidence_view",
    "audited_admin_conversation_evidence_policy",
    "audited_admin_message_evidence_policy",
    "audit_immutable_trigger",
    "admin_direct_audit_insert_policy",
    "direct_admin_listing_update_policy",
    "direct_admin_listing_report_update_policy",
    "direct_admin_user_report_update_policy",
    "authenticated_insert_admin_audit_logs",
    "authenticated_update_admin_audit_logs",
    "authenticated_delete_admin_audit_logs",
    "authenticated_insert_user_reports",
    "authenticated_update_user_reports",
    "authenticated_delete_user_reports",
    "authenticated_insert_listing_reports",
    "authenticated_update_listing_reports",
    "authenticated_delete_listing_reports",
    "anon_private_schema_usage",
    "authenticated_private_schema_usage",
    "jobs_employer_attestation_trigger",
    "private.report_rate_limit_events",
    "private.enforce_report_rate_limit",
    "search_public_listings_v2",
    "authenticated_insert_listing_id",
    "authenticated_update_listing_created_at",
    "authenticated_update_user_reports",
    "authenticated_update_listing_reports",
    "authenticated_update_admin_audit_logs",
    "authenticated_delete_admin_audit_logs",
    "authenticated_update_conversations",
    "authenticated_delete_conversations",
    "authenticated_insert_messages",
    "authenticated_update_messages",
    "authenticated_delete_messages",
    "anon_select_user_contact_details",
    "authenticated_insert_listing_reports_system_fields",
    "authenticated_update_listing_reports_status",
    "authenticated_insert_listing_reports_reporter_fields",
    "authenticated_insert_user_reports_system_fields",
    "authenticated_update_user_reports_status",
    "authenticated_insert_user_reports_reporter_fields",
    "authenticated_insert_user_reports_message_id",
    "admin_update_listing_report_rpc_exists",
    "authenticated_execute_admin_update_listing_report",
    "anon_execute_admin_update_listing_report",
    "admin_update_user_report_rpc_exists",
    "authenticated_execute_admin_update_user_report",
    "anon_execute_admin_update_user_report",
    "report_rate_limit_listing_trigger",
    "report_rate_limit_user_trigger",
    "chat_audio_delete_reference_guard",
    "chat_photos_delete_reference_guard",
    "chat_audio_select_reference_guard",
    "chat_photos_select_reference_guard"
  ]) {
    assert.ok(sql.includes(check), "missing parity check: " + check);
  }
});
