import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();
const adminDashboard = await readFile(
  new URL("../src/AdminDashboard.jsx", import.meta.url),
  "utf8",
);
const negativeAuthz = await readFile(
  new URL("../scripts/ci/admin-rpc-negative-authz-assertions.sql", import.meta.url),
  "utf8",
);

test("admin audit logs are read-only to browser roles and remain append-only", () => {
  assert.match(normalized, /revoke insert, update, delete on table public\.admin_audit_logs from public, anon, authenticated/);
  assert.match(normalized, /revoke truncate on table public\.admin_audit_logs from public, anon, authenticated/);
  assert.match(normalized, /grant select on table public\.admin_audit_logs to authenticated/);
  assert.match(normalized, /create trigger admin_audit_logs_immutable before update or delete on public\.admin_audit_logs/);
});

test("legacy column-level writes are removed from all moderation tables", () => {
  for (const table of [
    "user_reports",
    "listing_reports",
    "listing_risk_flags",
    "support_tickets",
    "seller_verification_requests",
    "admin_audit_logs",
  ]) {
    assert.ok(normalized.includes("'" + table + "'"), "missing column-grant cleanup for " + table);
  }
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /privilege_type = 'update'/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /grantee in \('public', 'anon', 'authenticated'\)/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.%i from public/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.%i from %i/);
});

test("admin membership cannot be changed through table or legacy column grants", () => {
  assert.match(normalized, /revoke all privileges on table public\.admin_users from public, anon, authenticated/);
  assert.match(normalized, /table_name = 'admin_users'/);
  assert.match(normalized, /revoke all \(%i\) on table public\.admin_users/);
  assert.match(normalized, /grant select on table public\.admin_users to authenticated/);
});

test("seller verification and support tickets retain only their submission fields", () => {
  assert.match(normalized, /revoke all privileges on table public\.seller_verification_requests from public, anon, authenticated/);
  assert.match(normalized, /grant insert \(user_id, document_path, document_type\) on table public\.seller_verification_requests to authenticated/);
  assert.match(normalized, /grant insert \(user_id, email, subject, category, message\) on table public\.support_tickets to authenticated/);
  assert.match(normalized, /revoke insert on table public\.support_tickets from public, anon, authenticated/);
});

test("reports, risk flags and support tickets cannot be directly edited by browser roles", () => {
  for (const table of ["user_reports", "listing_reports", "listing_risk_flags", "support_tickets"]) {
    assert.match(normalized, new RegExp("revoke update on table public\\." + table + " from public, anon, authenticated"));
  }
  assert.match(normalized, /revoke delete on table public\.user_reports from public, anon, authenticated/);
  assert.match(normalized, /revoke delete on table public\.listing_reports from public, anon, authenticated/);
  assert.match(normalized, /revoke insert, delete on table public\.listing_risk_flags from authenticated/);
});

test("administrator moderation RPCs derive actor identity from auth.uid and verify admin membership", () => {
  const functions = [
    "admin_update_user_report",
    "admin_update_listing_report",
    "admin_review_listing_risk_flag",
    "admin_review_seller_verification",
    "admin_clear_seller_verification_document",
    "admin_record_report_evidence_view",
    "admin_moderate_listing",
    "admin_update_support_ticket",
  ];
  for (const name of functions) {
    const start = normalized.indexOf("create or replace function public." + name + "(");
    assert.ok(start >= 0, "missing RPC " + name);
    const body = normalized.slice(start, normalized.indexOf("$function$;", start) + 12);
    assert.match(body, /auth\.uid\(\)/, name + " must derive actor from auth.uid()");
    assert.match(body, /public\.admin_users/, name + " must check admin membership");
    assert.match(body, /security definer/, name + " must use reviewed SECURITY DEFINER boundary");
    assert.match(body, /set search_path = ''/, name + " must pin search_path");
  }
});

test("migration delegates transaction control to Supabase", () => {
  assert.doesNotMatch(migration, /^(?:begin|commit|rollback)\s*;/im);
});


test("all legacy direct administrator UPDATE policies are removed", () => {
  for (const [table, policy] of [
    ["user_reports", "Admins can update user reports"],
    ["listing_reports", "Admins can update listing reports"],
    ["listings", "Admins can moderate listings"],
    ["seller_verification_requests", "Admins can review seller verification requests"],
    ["support_tickets", "Admins respond to support tickets"],
  ]) {
    assert.ok(
      normalized.includes('drop policy if exists "' + policy.toLowerCase() + '" on public.' + table),
      "missing direct admin UPDATE policy removal: " + policy,
    );
  }
});

test("all browser-facing admin RPCs have a reviewed function contract", () => {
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
    const start = normalized.indexOf("create or replace function public." + name + "(");
    assert.ok(start >= 0, "missing RPC " + name);
    const body = normalized.slice(start, normalized.indexOf("$function$;", start) + 12);
    assert.match(body, /auth\.uid\(\)/, name + " must derive actor from auth.uid()");
    assert.match(body, /public\.admin_users/, name + " must check admin membership");
    assert.match(body, /security definer/, name + " must use SECURITY DEFINER");
    assert.match(body, /set search_path = ''/, name + " must pin search_path");
  }
});


test("admin dashboard performs moderation writes only through the reviewed RPC path", () => {
  assert.doesNotMatch(
    adminDashboard,
    /\.from\(["'](?:user_reports|listing_reports|listings|seller_verification_requests|support_tickets)["']\)\s*\.(?:update|delete|upsert)\s*\(/,
  );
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
    assert.ok(
      adminDashboard.includes('"' + name + '"'),
      "admin dashboard must call " + name,
    );
  }
});


test("disposable database smoke exercises anonymous and non-admin denial for every admin RPC", () => {
  const rpcNames = [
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
  for (const name of rpcNames) {
    assert.ok(negativeAuthz.includes("public." + name + "("), "missing negative authorization call for " + name);
  }
  assert.match(negativeAuthz, /set local role authenticated/i);
  assert.match(negativeAuthz, /admin_update_user_report\([\s\S]*reviewing/i);
  assert.match(negativeAuthz, /report_marked_reviewing/i);
  assert.match(negativeAuthz, /request\.jwt\.claim\.sub/);
  assert.match(negativeAuthz, /set local role anon/i);
  assert.match(negativeAuthz, /set local role service_role/i);
  assert.match(negativeAuthz, /exception when insufficient_privilege/i);
  assert.match(negativeAuthz, /rollback;/i);
});
