import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

test("admin dashboard paginates every potentially large management dataset", () => {
  for (const table of [
    "user_reports",
    "listing_reports",
    "listings",
    "user_blocks",
    "profiles",
    "admin_audit_logs",
    "support_tickets",
    "seller_verification_requests",
    "listing_risk_flags",
  ]) {
    assert.match(
      source,
      new RegExp('fetchAllAdminRows\\(\\(\\) => supabase\\.from\\("' + table + '"'),
      table + " should use bounded pagination",
    );
  }
});

test("admin authorization remains a single-user lookup, not a paginated list", () => {
  assert.match(
    source,
    /supabase\.from\("admin_users"\)\.select\("user_id,role"\)\.eq\("user_id", user\.id\)\.maybeSingle\(\)/,
  );
  assert.doesNotMatch(
    source,
    /fetchAllAdminRows\(\(\) => supabase\.from\("admin_users"\)/,
  );
});
