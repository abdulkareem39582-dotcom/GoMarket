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

test("admin pagination uses a deterministic primary-key tie-breaker for every page", () => {
  for (const expression of [
    /from\("user_reports"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("listing_reports"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("listings"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("profiles"\)[^\n]*\.order\("id", \{ ascending: true \}\)/,
    /from\("admin_audit_logs"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("support_tickets"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("seller_verification_requests"\)[^\n]*\.order\("submitted_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/,
    /from\("listing_risk_flags"\)[^\n]*\.order\("detected_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/
  ]) assert.match(source, expression);
  assert.match(source, /from\("user_blocks"\)[^\n]*\.order\("blocker_id", \{ ascending: true \}\)\.order\("blocked_id", \{ ascending: true \}\)/);
});
