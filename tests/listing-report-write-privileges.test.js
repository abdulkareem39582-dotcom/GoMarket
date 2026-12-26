import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261226070000_restrict_listing_report_write_privileges.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();
const dashboard = await readFile(
  new URL("../src/AdminDashboard.jsx", import.meta.url),
  "utf8",
);

test("listing reports allow only reporter-supplied INSERT columns", () => {
  assert.match(normalized, /revoke insert, update, delete[\s\S]*?from public, anon, authenticated/);
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes("grant insert (listing_id, reporter_id, reason, details)"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|created_at|status)[^)]*\)/);
});

test("legacy listing-report writes and direct moderation policy are removed", () => {
  assert.ok(normalized.includes("revoke %s (%i) on table public.listing_reports"));
  assert.ok(normalized.includes('drop policy if exists "admins can update listing reports"'));
  assert.ok(normalized.includes("cmd = 'update'"));
  assert.ok(normalized.includes("unexpected listing_reports column grant"));
  assert.ok(normalized.includes("browser clients can still write listing-report system fields"));
});

test("listing-report moderation is a locked, audited SECURITY DEFINER RPC", () => {
  const start = normalized.indexOf("function public.admin_update_listing_report(");
  const end = normalized.indexOf("$function$;", start);
  assert.notEqual(start, -1);
  const body = normalized.slice(start, end);
  assert.match(body, /security definer/);
  assert.match(body, /set search_path = ''/);
  assert.match(body, /auth\.uid\(\)/);
  assert.match(body, /public\.admin_users/);
  assert.match(body, /status not in \('open', 'reviewing'\)/);
  assert.match(body, /for update/);
  assert.match(body, /insert into public\.admin_audit_logs/);
  assert.match(body, /listing_report_resolved/);
  assert.match(body, /listing_report_dismissed/);
  assert.match(body, /listing_report_marked_reviewing/);
});

test("only authenticated callers can execute the listing-report admin RPC", () => {
  assert.ok(normalized.includes("revoke all on function public.admin_update_listing_report(uuid, text)"));
  assert.ok(normalized.includes("from public, anon, service_role"));
  assert.ok(normalized.includes("grant execute on function public.admin_update_listing_report(uuid, text) to authenticated"));
  assert.ok(normalized.includes("has_function_privilege"));
  assert.match(dashboard, /rpc\("admin_update_listing_report"/);
});

test("user reports retain only reporter-submitted fields across schema variants", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.user_reports"));
  assert.ok(normalized.includes("grant insert (reporter_id, reported_user_id, conversation_id, reason)"));
  assert.ok(normalized.includes("information_schema.columns"));
  assert.ok(normalized.includes("column_name = 'message_id'"));
  assert.ok(normalized.includes("grant insert (message_id) on table public.user_reports"));
  assert.ok(normalized.includes('drop policy if exists "admins can update user reports"'));
  assert.ok(normalized.includes("unexpected user_reports column grant"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|created_at|status)[^)]*\)/);
});

test("user-report moderation is an admin-only audited SECURITY DEFINER RPC", () => {
  const start = normalized.indexOf("function public.admin_update_user_report(");
  const end = normalized.indexOf("$function$;", start);
  assert.notEqual(start, -1);
  const body = normalized.slice(start, end);
  assert.match(body, /security definer/);
  assert.match(body, /set search_path = ''/);
  assert.match(body, /auth\.uid\(\)/);
  assert.match(body, /public\.admin_users/);
  assert.match(body, /status not in \('open', 'reviewing'\)/);
  assert.match(body, /for update/);
  assert.match(body, /insert into public\.admin_audit_logs/);
  assert.match(body, /report_resolved/);
  assert.match(body, /report_dismissed/);
  assert.match(body, /report_marked_reviewing/);
  assert.ok(normalized.includes("grant execute on function public.admin_update_user_report(uuid, text) to authenticated"));
  assert.match(dashboard, /rpc\("admin_update_user_report"/);
});
