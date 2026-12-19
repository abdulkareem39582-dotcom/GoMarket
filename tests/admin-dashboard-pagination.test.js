import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

test("admin dashboard paginates every potentially large management dataset", () => {
  for (const table of ["user_reports","listing_reports","listings","user_blocks","profiles","admin_audit_logs","support_tickets","seller_verification_requests","listing_risk_flags"]) {
    assert.match(source, new RegExp('fetchAllAdminRows\\(\\(\\) => supabase\\.from\\("' + table + '"\\)'));
  }
});

test("admin authorization remains a single-user lookup, not a paginated list", () => {
  assert.match(source, /supabase\.from\("admin_users"\)\.select\("user_id,role"\)\.eq\("user_id", user\.id\)\.maybeSingle\(\)/);
  assert.doesNotMatch(source, /fetchAllAdminRows\(\(\) => supabase\.from\("admin_users"\)/);
});

test("admin queries use deterministic tie-breakers", () => {
  assert.match(source, /from\("user_reports"\)[^\n]*\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: true \}\)/);
  assert.match(source, /from\("user_blocks"\)[^\n]*\.order\("blocker_id", \{ ascending: true \}\)\.order\("blocked_id", \{ ascending: true \}\)/);
  assert.match(source, /from\("profiles"\)[^\n]*\.order\("id", \{ ascending: true \}\)/);
});

test("admin management lists render bounded pages with accessible navigation", () => {
  assert.ok(source.includes("const ADMIN_PAGE_SIZE = 25"));
  assert.ok(source.includes("function pageRows(key, rows)"));
  assert.ok(source.includes("function renderAdminPagination(key, total)"));
  for (const key of ["payments", "reports", "listingReports", "listings", "blocks", "users", "risk", "verification", "support", "logs"]) {
    assert.ok(source.includes(`pageRows("${key}"`), `missing page slicing for ${key}`);
    assert.ok(source.includes(`renderAdminPagination("${key}"`), `missing page controls for ${key}`);
  }
  assert.ok(source.includes('aria-label={t("Admin list pages")}'));
  assert.ok(source.includes("setAdminPages({})"));
});
