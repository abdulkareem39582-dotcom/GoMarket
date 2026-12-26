import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227040000_secure_listing_report_moderation_writes.sql", import.meta.url),
  "utf8",
);
const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const submission = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("listing report clients can insert only reporter payload and cannot update or delete reports", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.listing_reports from public, anon, authenticated"));
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes("grant insert (listing_id, reporter_id, reason, details) on table public.listing_reports to authenticated"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|created_at|status)[^)]*\)/);
});

test("listing report moderation is admin-only, validates transitions, and locks the report row", () => {
  assert.ok(normalized.includes("v_admin_id uuid := auth.uid()"));
  assert.ok(normalized.includes("public.admin_users"));
  assert.ok(normalized.includes("p_status not in ('reviewing', 'resolved', 'dismissed')"));
  assert.ok(normalized.includes("for update"));
  assert.ok(normalized.includes("v_report.status not in ('open', 'reviewing')"));
});

test("moderation update and audit entry occur in the same database function transaction", () => {
  assert.ok(normalized.includes("update public.listing_reports set status = p_status"));
  assert.ok(normalized.includes("insert into public.admin_audit_logs"));
  assert.ok(normalized.includes("return pg_catalog.jsonb_build_object('report_id', p_report_id, 'status', p_status)"));
});

test("admin RPC is hardened and matches the frontend moderation call", () => {
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("alter function public.admin_update_listing_report(uuid, text) owner to postgres"));
  assert.ok(normalized.includes("revoke all on function public.admin_update_listing_report(uuid, text) from public, anon, service_role"));
  assert.ok(normalized.includes("grant execute on function public.admin_update_listing_report(uuid, text) to authenticated"));
  assert.ok(admin.includes('supabase.rpc("admin_update_listing_report"'));
});

test("reporter submission still sends only allowed report payload fields", () => {
  assert.ok(submission.includes('supabase.from("listing_reports").insert({'));
  assert.ok(submission.includes("listing_id: listing.id"));
  assert.ok(submission.includes("reporter_id: user.id"));
  assert.ok(submission.includes("reason,"));
  assert.ok(submission.includes("details: validation.value.details"));
});
