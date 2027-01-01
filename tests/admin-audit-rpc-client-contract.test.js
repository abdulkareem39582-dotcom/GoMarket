import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);

function functionSource(name) {
  const start = dashboard.indexOf("async function " + name + "(");
  assert.ok(start >= 0, "missing " + name);
  const next = dashboard.indexOf("\n  async function ", start + 10);
  const constNext = dashboard.indexOf("\n  const listingReasonLabel", start + 10);
  const ends = [next, constNext].filter(index => index >= 0);
  return dashboard.slice(start, ends.length ? Math.min(...ends) : dashboard.length);
}

test("admin audit records are never written directly by the browser client", () => {
  assert.doesNotMatch(dashboard, /\.from\(["']admin_audit_logs["']\)\.insert/);
});

test("admin report, risk, listing and seller-verification decisions use audited RPCs", () => {
  const cases = [
    ["updateReport", "admin_update_user_report", /\.from\(["']user_reports["']\)\.update/],
    ["updateListingReport", "admin_update_listing_report", /\.from\(["']listing_reports["']\)\.update/],
    ["reviewRiskFlag", "admin_review_listing_risk_flag", /\.from\(["']listing_risk_flags["']\)\.update/],
    ["moderateListing", "admin_moderate_listing", /\.from\(["']listings["']\)\.update/],
    ["reviewVerificationRequest", "admin_review_seller_verification", /\.from\(["']seller_verification_requests["']\)\.update/],
    ["updateSupportTicket", "admin_update_support_ticket", /\.from\(["']support_tickets["']\)\.update/],
  ];
  for (const [name, rpc, directWrite] of cases) {
    const source = functionSource(name);
    assert.ok(source.includes('"' + rpc + '"') && source.includes("supabase.rpc"), "missing RPC " + rpc);
    assert.doesNotMatch(source, directWrite);
  }
});

test("evidence access is audited before conversation or message content is read", () => {
  const source = functionSource("viewReportEvidence");
  const audit = source.indexOf('rpc("admin_record_report_evidence_view"');
  const conversation = source.indexOf('.from("conversations")');
  const messages = source.indexOf('.from("messages")');
  assert.ok(audit >= 0 && conversation > audit && messages > audit);
  assert.doesNotMatch(source, /\.from\(["']admin_audit_logs["']\)\.insert/);
});

test("warning and payment review notes use server-derived admin identity RPCs", () => {
  assert.match(functionSource("recordWarning"), /rpc\("admin_record_user_warning"/);
  assert.match(functionSource("recordServicePaymentReviewNote"), /rpc\("admin_record_service_payment_review_note"/);
});

test("verification document reference is cleared through the audited RPC after storage deletion", () => {
  const source = functionSource("reviewVerificationRequest");
  const remove = source.indexOf('.storage.from("seller-verification").remove');
  const clear = source.indexOf('rpc("admin_clear_seller_verification_document"');
  assert.ok(remove >= 0 && clear > remove);
});

test("migration creates the audited RPC surface and removes direct audit mutations", () => {
  for (const name of [
    "admin_update_user_report",
    "admin_update_listing_report",
    "admin_review_listing_risk_flag",
    "admin_review_seller_verification",
    "admin_clear_seller_verification_document",
    "admin_record_report_evidence_view",
    "admin_moderate_listing",
    "admin_update_support_ticket",
    "admin_record_user_warning",
    "admin_record_service_payment_review_note",
  ]) {
    assert.ok(migration.includes("function public." + name + "("), "missing " + name);
  }
  assert.match(migration, /admin_audit_logs_immutable/);
  assert.match(migration, /reject_admin_audit_mutation/);
  assert.match(migration, /drop policy if exists "Admins can create moderation audit logs"/);
  assert.match(migration, /revoke insert, update, delete\s+on table public\.admin_audit_logs/);
  assert.match(migration, /grant select on table public\.admin_audit_logs to authenticated/);
});


test("listing moderation cannot bypass suspended-account or expiry guards", () => {
  assert.match(migration, /private\.prevent_suspended_listing_activation/);
  assert.match(migration, /user_moderation m/);
  assert.match(migration, /listings_block_suspended_activation/);
  assert.match(migration, /refresh_listing_expiry_on_reactivation/);
  assert.match(migration, /new\.expires_at := pg_catalog\.now\(\) \+ interval '30 days'/);
});


test("service-payment audit RPC checks dynamic lookup row count explicitly", () => {
  assert.match(migration, /get diagnostics v_rows = row_count/);
  assert.match(migration, /if v_rows = 0 then/);
});


test("every exposed admin RPC derives and verifies the administrator identity", () => {
  const names = [
    "admin_update_user_report",
    "admin_update_listing_report",
    "admin_review_listing_risk_flag",
    "admin_review_seller_verification",
    "admin_clear_seller_verification_document",
    "admin_record_report_evidence_view",
    "admin_moderate_listing",
    "admin_update_support_ticket",
    "admin_record_user_warning",
    "admin_record_service_payment_review_note",
  ];
  for (const name of names) {
    const start = migration.lastIndexOf("create or replace function public." + name + "(");
    const end = migration.indexOf("$function$;", start);
    assert.ok(start >= 0 && end > start, "missing function body " + name);
    const definition = migration.slice(start, end);
    assert.match(definition, /security definer/i);
    assert.match(definition, /set search_path = ''/i);
    assert.match(definition, /auth\.uid\(\)/);
    assert.match(definition, /public\.admin_users/);
    assert.ok(migration.includes("revoke all on function public." + name + "("), "missing revoke " + name);
    assert.ok(migration.includes("grant execute on function public." + name + "("), "missing grant " + name);
  }
});


test("audited chat evidence policies are replaced idempotently on staging", () => {
  const conversationDrop = migration.indexOf('drop policy if exists "Admins can investigate audited reported conversations"');
  const conversationCreate = migration.indexOf('create policy "Admins can investigate audited reported conversations"');
  const messageDrop = migration.indexOf('drop policy if exists "Admins can review audited reported chat evidence"');
  const messageCreate = migration.indexOf('create policy "Admins can review audited reported chat evidence"');
  assert.ok(conversationDrop >= 0 && conversationCreate > conversationDrop);
  assert.ok(messageDrop >= 0 && messageCreate > messageDrop);

  const legacyConversationPolicyDrop = migration.indexOf('drop policy if exists "Admins can investigate reported conversations"');
  assert.ok(legacyConversationPolicyDrop >= 0 && conversationCreate > legacyConversationPolicyDrop,
    "the legacy broad administrator conversation-read policy must be removed");
  const conversationPolicy = migration.slice(conversationCreate, migration.indexOf(";", conversationCreate) + 1);
  assert.match(conversationPolicy, /audit\.admin_id = \(select auth\.uid\(\)\)/);
  assert.match(conversationPolicy, /audit\.action = 'report_evidence_viewed'/);
  assert.match(conversationPolicy, /audit\.created_at >= now\(\) - interval '10 minutes'/);

  const legacyMessagePolicyDrop = migration.indexOf('drop policy if exists "Admins can review reported chat evidence"');
  assert.ok(legacyMessagePolicyDrop >= 0 && messageCreate > legacyMessagePolicyDrop,
    "the legacy broad administrator message-read policy must be removed");
  const messagePolicy = migration.slice(messageCreate, migration.indexOf(";", messageCreate) + 1);
  assert.match(messagePolicy, /audit\.admin_id = \(select auth\.uid\(\)\)/);
  assert.match(messagePolicy, /audit\.action = 'report_evidence_viewed'/);
  assert.match(messagePolicy, /audit\.created_at >= now\(\) - interval '10 minutes'/);

  assert.match(conversationPolicy, /audit\.report_id = r\.id/);
  assert.match(conversationPolicy, /r\.conversation_id = conversations\.id/);
  assert.match(messagePolicy, /audit\.report_id = r\.id/);
  assert.match(messagePolicy, /r\.conversation_id = messages\.conversation_id/);

  const evidenceRpc = finalMigrationFunctionSource("admin_record_report_evidence_view");
  assert.match(evidenceRpc, /from public\.user_reports[\s\S]*for update/i);
  assert.match(evidenceRpc, /v_report\.conversation_id is null/i);
  assert.match(evidenceRpc, /admin_id, report_id, target_user_id, action, notes/i);
});

test("final report moderation RPC definitions reject transitions from terminal states", () => {
  for (const name of ["admin_update_user_report", "admin_update_listing_report"]) {
    const marker = "create or replace function public." + name + "(";
    const start = migration.lastIndexOf(marker);
    assert.ok(start >= 0, "missing final definition for " + name);
    const end = migration.indexOf("$function$;", start);
    assert.ok(end > start, "missing final function body for " + name);
    const definition = migration.slice(start, end);
    assert.match(definition, /v_report\.status not in\s*\(\s*'open'\s*,\s*'reviewing'\s*\)/);
    assert.match(definition, /Only open or reviewing/);
    assert.match(definition, /for update/);
  }
});

function finalMigrationFunctionSource(name) {
  const marker = "create or replace function public." + name + "(";
  const start = migration.lastIndexOf(marker);
  assert.ok(start >= 0, "missing final definition for " + name);
  const end = migration.indexOf("$function$;", start);
  assert.ok(end > start, "missing final function body for " + name);
  return migration.slice(start, end);
}

test("final risk-flag RPC only reviews open flags and records the decision", () => {
  const definition = finalMigrationFunctionSource("admin_review_listing_risk_flag");
  assert.match(definition, /v_flag\.status\s*<>\s*'open'/);
  assert.match(definition, /for update/i);
  assert.match(definition, /insert into public\.admin_audit_logs/i);
});

test("final verification-document RPC requires a reviewed request and unchanged path", () => {
  const definition = finalMigrationFunctionSource("admin_clear_seller_verification_document");
  assert.match(definition, /v_request\.status not in\s*\(\s*'approved'\s*,\s*'rejected'\s*\)/);
  assert.match(definition, /v_request\.document_path is distinct from p_expected_document_path/i);
  assert.match(definition, /for update/i);
  assert.match(definition, /insert into public\.admin_audit_logs/i);
});

test("final evidence-view RPC refuses reports without a conversation", () => {
  const definition = finalMigrationFunctionSource("admin_record_report_evidence_view");
  assert.match(definition, /v_report\.conversation_id is null/i);
  assert.match(definition, /insert into public\.admin_audit_logs/i);
});

test("final listing moderation RPC rejects expired restores and preserves hidden marker", () => {
  const definition = finalMigrationFunctionSource("admin_moderate_listing");
  assert.match(definition, /v_listing\.expires_at is not null and v_listing\.expires_at <= pg_catalog\.now\(\)/);
  assert.match(definition, /'_moderationHidden'/);
  assert.match(definition, /insert into public\.admin_audit_logs/i);
});

test("final service-payment RPC verifies that the locked order exists", () => {
  const definition = finalMigrationFunctionSource("admin_record_service_payment_review_note");
  assert.match(definition, /get diagnostics v_rows = row_count/i);
  assert.match(definition, /if v_rows = 0 then/i);
  assert.match(definition, /for update/i);
});

test("suspended-listing activation guard fails fast to avoid row/advisory lock inversion", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
    "utf8",
  );
  const start = migration.lastIndexOf("create or replace function private.prevent_suspended_listing_activation()");
  const end = migration.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "activation guard function must exist");
  const guard = migration.slice(start, end);
  assert.match(guard, /pg_catalog\.pg_try_advisory_xact_lock\(/);
  assert.match(guard, /using errcode = '40001'/);
  assert.doesNotMatch(guard, /pg_catalog\.pg_advisory_xact_lock\(/);
  assert.ok(
    guard.indexOf("pg_catalog.pg_try_advisory_xact_lock") < guard.indexOf("if exists"),
    "the lock must be acquired before reading moderation state",
  );
});
