import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

test("admin dashboard paginates every potentially large management dataset", () => {
  for (const table of ["user_reports", "listing_reports", "listings", "user_blocks", "profiles", "admin_audit_logs", "support_tickets", "seller_verification_requests", "listing_risk_flags"]) {
    assert.match(source, new RegExp('fetchAllAdminRows\\(\\(\\) => supabase\\.from\\("' + table + '"\\)'));
  }
});

test("admin authorization remains a single-user lookup, not a paginated list", () => {
  assert.ok(source.includes('supabase.from("admin_users").select("user_id,role").eq("user_id", user.id).maybeSingle()'));
  assert.equal(source.includes('fetchAllAdminRows(() => supabase.from("admin_users")'), false);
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
