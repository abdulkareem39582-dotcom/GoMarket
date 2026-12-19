import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin report evidence loads an exact message even when it is outside the latest 200", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(report\.message_id && !evidenceMessages\.some/);
  assert.match(source, /\.eq\("id", report\.message_id\)\.maybeSingle\(\)/);
  assert.match(source, /evidenceMessages = \[\.\.\.evidenceMessages, reportedMessage\]\.sort/);
});

test("admin evidence highlights the reported message, exports its ID and audits before reading", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(source, /report\.message_id === message\.id \? " reported" : ""/);
  assert.match(source, /t\("Reported message"\)/);
  assert.match(source, /"Message ID"/);
  assert.match(source, /report\.message_id \|\| ""/);
  const start = source.indexOf("async function viewReportEvidence(report)");
  const end = source.indexOf("async function moderateListing", start);
  const fn = source.slice(start, end);
  assert.ok(fn.indexOf("admin_record_report_evidence_view") < fn.indexOf('.from("messages")'));
});

test("user and listing reports remain in their existing admin queues", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(source, /supabase\.from\("user_reports"\)/);
  assert.match(source, /supabase\.from\("listing_reports"\)/);
  assert.match(source, /function updateReport\(report, status\)/);
  assert.match(source, /function updateListingReport\(report, status\)/);
});
