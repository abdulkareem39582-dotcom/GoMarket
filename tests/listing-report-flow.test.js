import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing report requires a signed-in user and cannot report their own listing", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(!user\?\.id \|\| !listing\?\.id \|\| listing\.user_id === user\.id \|\| loading\) return/);
  assert.match(source, /listing_id: listing\.id/);
  assert.match(source, /reporter_id: user\.id/);
});

test("listing report network failures restore the form and show a retryable error", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /try \{[\s\S]*?supabase\.from\("listing_reports"\)\.insert/);
  assert.match(source, /catch \{\s*setMessage\(t\("Could not submit your report/);
  assert.match(source, /finally \{\s*setLoading\(false\)/);
});

test("listing reports remain reasoned, bounded and use the existing admin queue", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /maxLength="1000"/);
  assert.match(source, /reason,/);
  assert.match(source, /validateReportPayload\(\{ targetId: listing\.id, reporterId: user\.id, reason, details \}/);
  assert.match(source, /details: validation\.value\.details/);
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(admin, /supabase\.from\("listing_reports"\)/);
  assert.match(admin, /async function updateListingReport\(report, status\)/);
});
