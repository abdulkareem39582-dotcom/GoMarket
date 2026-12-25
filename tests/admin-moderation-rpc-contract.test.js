import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261214200000_atomic_admin_moderation_decisions.sql", import.meta.url),
  "utf8",
);
const privileges = await readFile(
  new URL("../supabase/migrations/20261214203000_admin_moderation_write_privileges.sql", import.meta.url),
  "utf8",
);
const privilegeFollowup = await readFile(
  new URL("../supabase/migrations/20261214210000_admin_moderation_privilege_followup.sql", import.meta.url),
  "utf8",
);
const transitionGuards = await readFile(
  new URL("../supabase/migrations/20261214213000_admin_moderation_transition_guards.sql", import.meta.url),
  "utf8",
);
const dashboard = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

const adminFunctions = [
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

test("admin moderation RPCs are SECURITY DEFINER with a locked search path and server-derived admin identity", () => {
  for (const name of adminFunctions) {
    const start = migration.indexOf(`function public.${name}(`);
    assert.notEqual(start, -1, `missing ${name}`);
    const body = migration.slice(start, migration.indexOf("$function$;", start) + "$function$;".length);
    assert.match(body, /security definer/i, `${name} must be SECURITY DEFINER`);
    assert.match(body, /set search_path = ''/i, `${name} must lock search_path`);
    assert.match(body, /auth\.uid\(\)/, `${name} must derive the actor from auth.uid()`);
    assert.match(body, /public\.admin_users/, `${name} must check the admin allowlist`);
  }
});

test("admin moderation RPCs are not executable by anon or service_role and are granted to authenticated", () => {
  for (const name of adminFunctions) {
    const revokeLine = migration.split("\n").find(line =>
      line.startsWith(`revoke all on function public.${name}(`) &&
      line.endsWith(" from public,anon,service_role;")
    );
    assert.ok(revokeLine, `missing execute revoke for ${name}`);
    const signature = revokeLine.slice(revokeLine.indexOf("(") + 1, revokeLine.indexOf(")"));
    assert.ok(migration.includes(`grant execute on function public.${name}(${signature}) to authenticated;`), `missing authenticated grant for ${name}`);
  }
});

test("admin dashboard uses protected RPCs instead of direct audit-log inserts", () => {
  for (const name of adminFunctions) {
    if (name === "admin_clear_seller_verification_document") {
      assert.ok(dashboard.includes(`rpc("${name}"`));
    } else if (name === "admin_moderate_listing") {
      assert.ok(dashboard.includes(`rpc(\n      "${name}"`));
    } else {
      assert.ok(dashboard.includes(`rpc("${name}"`));
    }
  }
  assert.doesNotMatch(dashboard, /from\(["']admin_audit_logs["']\)\.insert/);
});

test("moderation tables and audit logs cannot be directly mutated by browser roles", () => {
  for (const table of ["user_reports", "listing_reports", "listing_risk_flags", "support_tickets"]) {
    assert.ok(
      privileges.includes(`revoke update on table public.${table} from public, anon, authenticated;`),
      `direct UPDATE must be revoked for ${table}`,
    );
  }
  assert.match(privileges, /revoke insert, update, delete on table public\.admin_audit_logs/i);
  assert.match(privileges, /revoke truncate on table public\.admin_audit_logs/i);
  assert.match(privileges, /revoke delete on table public\.user_reports from public, anon, authenticated/i);
  assert.match(privileges, /revoke delete on table public\.listing_reports from public, anon, authenticated/i);
  assert.match(privileges, /before update or delete on public\.admin_audit_logs/i);
  assert.match(privileges, /grant insert \(user_id, document_path, document_type\)[\s\S]*?to authenticated/i);
  assert.match(privileges, /revoke insert \(status, reviewed_at, reviewed_by, admin_note\)/i);
});

test("report and support-ticket submission INSERT grants are preserved", () => {
  const insertScope = privileges.slice(privileges.indexOf("privilege_type = 'INSERT'"));
  assert.match(
    insertScope,
    /table_name in \('listing_risk_flags', 'seller_verification_requests', 'admin_audit_logs'\)/,
  );
  assert.doesNotMatch(insertScope, /table_name in \([^)]*'user_reports'[^)]*\)/);
});

test("optional service payment table is resolved only when its audit RPC is called", () => {
  assert.match(
    migration,
    /execute 'select user_id from public\.service_payment_orders where id = \$1 for update'/,
  );
  assert.doesNotMatch(migration, /service_payment_orders%rowtype/i);
});

test("chat evidence is not displayed unless the access audit RPC succeeds", () => {
  const start = dashboard.indexOf("async function viewReportEvidence(report)");
  const end = dashboard.indexOf("async function moderateListing", start);
  const handler = dashboard.slice(start, end);
  const audit = handler.indexOf('rpc("admin_record_report_evidence_view"');
  const display = handler.indexOf("setEvidenceByReport(prev => ({ ...prev, [report.id]: { conversation, messages: evidenceMessages, reportedMessageError } }))");
  assert.notEqual(audit, -1);
  assert.notEqual(display, -1);
  assert.ok(audit < display, "audit must succeed before evidence is placed in display state");
  assert.match(handler, /if \(auditError\)[\s\S]*?The evidence was not displayed/);
});

test("internal risk and support tables cannot be truncated or have triggers installed by browser roles", () => {
  assert.ok(privilegeFollowup.includes("revoke truncate, trigger, references"));
  assert.ok(privilegeFollowup.includes("on table public.listing_risk_flags"));
  assert.ok(privilegeFollowup.includes("on table public.support_tickets"));
  assert.ok(privilegeFollowup.includes("from public, anon, authenticated"));
});

test("support ticket submissions can set only user-provided fields", () => {
  assert.ok(privilegeFollowup.includes("revoke insert on table public.support_tickets from public, anon, authenticated"));
  assert.ok(privilegeFollowup.includes("grant insert (user_id, email, subject, category, message)"));
  assert.ok(privilegeFollowup.includes("information_schema.column_privileges"));
  assert.ok(privilegeFollowup.includes("table_name = 'support_tickets'"));
  assert.ok(privilegeFollowup.includes("privilege_type = 'INSERT'"));
});


test("report and risk moderation RPCs reject changes to terminal records", () => {
  for (const name of ["admin_update_user_report", "admin_update_listing_report"]) {
    const start = transitionGuards.indexOf(`function public.${name}(`);
    const body = transitionGuards.slice(start, transitionGuards.indexOf("$function$;", start));
    assert.match(body, /status not in \('open','reviewing'\)/i, `${name} must reject terminal reports`);
  }
  const riskStart = transitionGuards.indexOf("function public.admin_review_listing_risk_flag(");
  const riskBody = transitionGuards.slice(riskStart, transitionGuards.indexOf("$function$;", riskStart));
  assert.match(riskBody, /v_flag\.status <> 'open'/i, "risk flags may only be reviewed once while open");
});

test("chat evidence access is audited before conversation and message content is fetched", () => {
  const start = dashboard.indexOf("async function viewReportEvidence(report)");
  const end = dashboard.indexOf("async function moderateListing", start);
  const handler = dashboard.slice(start, end);
  const audit = handler.indexOf('rpc("admin_record_report_evidence_view"');
  const conversationRead = handler.indexOf('.from("conversations")');
  const messageRead = handler.indexOf('.from("messages")');
  assert.ok(audit >= 0 && audit < conversationRead && audit < messageRead);
  const auditFailure = handler.indexOf("if (auditError)");
  const stopLoading = handler.indexOf('setEvidenceLoading("");', auditFailure);
  const earlyReturn = handler.indexOf("return;", stopLoading);
  assert.ok(auditFailure >= 0 && stopLoading > auditFailure && earlyReturn > stopLoading);
});

const auditActionConstraint = await readFile(
  new URL("../supabase/migrations/20261225233828_sync_admin_audit_action_constraint.sql", import.meta.url),
  "utf8",
);

test("admin audit action constraint includes every action emitted by moderation RPCs", () => {
  const requiredActions = [
    "report_resolved",
    "report_dismissed",
    "report_marked_reviewing",
    "report_evidence_viewed",
    "warning_recorded",
    "block_reviewed",
    "listing_report_resolved",
    "listing_report_dismissed",
    "listing_report_marked_reviewing",
    "support_ticket_replied",
    "support_ticket_resolved",
    "support_ticket_reopened",
    "listing_hidden",
    "listing_restored",
    "account_suspended",
    "account_banned",
    "account_restored",
    "moderation_lock_reconciled",
    "listing_risk_reviewed",
    "listing_risk_dismissed",
    "seller_identity_verified",
    "seller_identity_verification_rejected",
    "seller_verification_document_deleted",
    "service_payment_review_note",
  ];
  for (const action of requiredActions) {
    assert.ok(
      auditActionConstraint.includes(`'${action}'`),
      `admin_audit_logs_action_check must permit ${action}`,
    );
  }
  assert.match(auditActionConstraint, /drop constraint if exists admin_audit_logs_action_check/i);
  assert.match(auditActionConstraint, /add constraint admin_audit_logs_action_check[\s\S]*?check \(action = any/i);
});


const paymentReviewFix = await readFile(
  new URL("../supabase/migrations/20261226033000_fix_service_payment_review_row_detection.sql", import.meta.url),
  "utf8",
);

test("service payment review checks dynamic query row count instead of stale FOUND", () => {
  const start = paymentReviewFix.indexOf("function public.admin_record_service_payment_review_note(");
  const body = paymentReviewFix.slice(start, paymentReviewFix.indexOf("$function$;", start));
  const execute = body.indexOf("execute 'select user_id");
  const diagnostics = body.indexOf("get diagnostics v_rows = row_count", execute);
  const missingCheck = body.indexOf("if v_rows = 0", diagnostics);
  const auditInsert = body.indexOf("insert into public.admin_audit_logs", missingCheck);
  assert.ok(execute >= 0 && diagnostics > execute && missingCheck > diagnostics && auditInsert > missingCheck);
  assert.doesNotMatch(body, /if not found/i);
  assert.match(body, /set search_path = ''/i);
  assert.match(body, /public\.admin_users/);
});
