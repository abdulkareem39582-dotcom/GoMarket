import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readMigration = name => readFile(
  new URL(`../supabase/migrations/${name}`, import.meta.url),
  "utf8",
);

const profile = await readMigration("20261215120000_profile_trust_flag_hardening_current_main.sql");
const listingSystemFields = await readMigration("20261219010906_listing_system_managed_fields.sql");
const listingGrantReconciliation = await readMigration("20261222110000_reconcile_listing_column_write_grants.sql");
const suspendedActivation = await readMigration("20261216101000_block_suspended_listing_activation.sql");
const moderatedListingGuard = await readMigration("20261219025745_prevent_seller_reactivating_moderated_listings.sql");
const defaultAcl = await readMigration("20261226003913_restrict_public_default_ddl_privileges.sql");
const reportRateLimits = await readMigration("20261219011356_report_rate_limits.sql");
const reportMessageReference = await readMigration("20261219151000_add_message_level_user_reports.sql");
const reportPrivilegeReconciliation = await readMigration("20261226070000_restrict_listing_report_write_privileges.sql");
const auditActionConstraint = await readMigration("20261225233828_sync_admin_audit_action_constraint.sql");

test("browser clients cannot create profiles or write verification flags", () => {
  assert.match(profile, /drop policy if exists "Users can insert their own profile"/i);
  assert.match(profile, /revoke all privileges on table public\.profiles\s+from public, anon, authenticated/i);
  assert.match(profile, /grant update \(\s*display_name,\s*avatar_url,\s*bio,\s*location\s*\)/i);
  assert.doesNotMatch(profile, /grant insert\s*\(/i);
  assert.match(profile, /create trigger on_auth_user_created\s+after insert on auth\.users/i);
  assert.match(profile, /execute function public\.handle_new_user\(\)/i);
  assert.match(profile, /sync_profile_email_verification/);
});

test("seller listing writes exclude identity and server-managed timestamps", () => {
  assert.match(listingGrantReconciliation, /revoke insert, update on table public\.listings\s+from public, anon, authenticated/i);
  const insertGrant = listingGrantReconciliation.match(/grant insert \(([\s\S]*?)\) on table public\.listings to authenticated/i)?.[1] || "";
  const updateGrant = listingGrantReconciliation.match(/grant update \(([\s\S]*?)\) on table public\.listings to authenticated/i)?.[1] || "";
  assert.ok(insertGrant.length > 0, "seller INSERT allowlist must exist");
  assert.ok(updateGrant.length > 0, "seller UPDATE allowlist must exist");
  for (const forbidden of ["id", "created_at", "updated_at", "expires_at", "status"]) {
    assert.doesNotMatch(insertGrant, new RegExp(`\\b${forbidden}\\b`, "i"), `seller INSERT must not include ${forbidden}`);
  }
  for (const forbidden of ["id", "user_id", "created_at", "updated_at"]) {
    assert.doesNotMatch(updateGrant, new RegExp(`\\b${forbidden}\\b`, "i"), `seller UPDATE must not include ${forbidden}`);
  }
  assert.match(updateGrant, /status/i, "seller status transitions are intentionally supported");
  assert.match(updateGrant, /expires_at/i, "renewal is supported only through the expiry guard");
});

test("listing renewal uses database time and moderation/suspension guards remain installed", () => {
  assert.match(listingSystemFields, /function public\.guard_listing_expiry_write\(\)[\s\S]*?set search_path = pg_catalog, public/i);
  assert.match(listingSystemFields, /new\.expires_at := pg_catalog\.now\(\) \+ interval '30 days'/i);
  assert.match(listingSystemFields, /function public\.renew_listing\(p_listing_id uuid\)[\s\S]*?security invoker/i);
  assert.match(suspendedActivation, /create trigger listings_block_suspended_activation[\s\S]*?before insert or update of status, user_id/i);
  assert.match(moderatedListingGuard, /create trigger listings_guard_moderation_hidden_state[\s\S]*?before insert or update of status, details/i);
  assert.match(moderatedListingGuard, /Only administrators can mark a listing as moderation-hidden/i);
});

test("public default ACL hardening preserves browser CRUD but removes DDL privileges", () => {
  assert.match(defaultAcl, /alter default privileges for role postgres in schema public\s+revoke references, trigger, truncate, maintain on tables\s+from anon, authenticated/i);
  for (const role of ["anon", "authenticated"]) {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      assert.ok(defaultAcl.includes(`has_table_privilege('${role}', v_probe, '${privilege}')`));
    }
    for (const privilege of ["REFERENCES", "TRIGGER", "TRUNCATE", "MAINTAIN"]) {
      assert.ok(defaultAcl.includes(`has_table_privilege('${role}', v_probe, '${privilege}')`));
    }
  }
});


test("report migration sequence preserves production compatibility and audited moderation", () => {
  assert.ok(reportRateLimits.includes("create trigger enforce_report_rate_limit"));
  assert.ok(reportRateLimits.includes("on public.listing_reports"));
  assert.ok(reportRateLimits.includes("on public.user_reports"));
  assert.ok(reportRateLimits.includes("actor uuid := auth.uid()"));
  assert.ok(reportMessageReference.includes("add column if not exists message_id uuid"));
  assert.ok(reportPrivilegeReconciliation.includes("column_name = 'message_id'"));
  assert.ok(reportPrivilegeReconciliation.includes("grant insert (message_id)"));
  assert.ok(reportPrivilegeReconciliation.includes('drop policy if exists "Admins can update listing reports"'));
  assert.ok(reportPrivilegeReconciliation.includes('drop policy if exists "Admins can update user reports"'));
  assert.ok(reportPrivilegeReconciliation.includes("create or replace function public.admin_update_listing_report"));
  assert.ok(reportPrivilegeReconciliation.includes("create or replace function public.admin_update_user_report"));
  assert.ok(reportPrivilegeReconciliation.includes("A direct listing_reports UPDATE policy remains"));
  for (const action of ["listing_report_resolved", "listing_report_dismissed", "listing_report_marked_reviewing"]) {
    assert.ok(auditActionConstraint.includes(`'${action}'`));
  }
});
