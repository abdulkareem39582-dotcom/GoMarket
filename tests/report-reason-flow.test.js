import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("user reports use the shared allowed reason list and validate before insert", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /import \{ USER_REPORT_REASONS, validateReportPayload \} from "\.\/lib\/seller-trust-utils\.js"/);
  assert.match(messages, /USER_REPORT_REASONS\.map\(\(value, index\)/);
  assert.match(messages, /validateReportPayload\(\{ targetId: selected\.otherUserId, reporterId: user\.id, reason \}, USER_REPORT_REASONS\)/);
  assert.match(messages, /reason: validation\.value\.reason/);
});

test("listing reports use allowed reason codes, validate details and include harassment", async () => {
  const report = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(report, /LISTING_REPORT_REASONS, validateReportPayload/);
  assert.match(report, /\["harassment", "Harassment or abusive behaviour"\]/);
  assert.match(report, /validateReportPayload\(\{ targetId: listing\.id, reporterId: user\.id, reason, details \}, LISTING_REPORT_REASONS\)/);
  assert.match(report, /details: validation\.value\.details/);
});

test("report reason choices remain within the existing database constraints", async () => {
  const trust = await readFile(new URL("../src/lib/seller-trust-utils.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261210000000_seller_trust_moderation.sql", import.meta.url), "utf8");
  assert.match(trust, /USER_REPORT_REASONS = Object\.freeze\(\[[\s\S]*"spam"[\s\S]*"scam_fraud"[\s\S]*"harassment"[\s\S]*"threats"[\s\S]*"other"/);
  assert.match(trust, /LISTING_REPORT_REASONS = Object\.freeze\(\[[\s\S]*"harassment"/);
  assert.match(migration, /'wrong_category','harassment','other'/);
});

test("invalid report reasons are rejected by the shared validator", async () => {
  const { validateReportPayload, USER_REPORT_REASONS } = await import("../src/lib/seller-trust-utils.js");
  assert.equal(validateReportPayload({ targetId: "target", reporterId: "reporter", reason: "invalid" }, USER_REPORT_REASONS).valid, false);
  assert.equal(validateReportPayload({ targetId: "target", reporterId: "reporter", reason: "spam" }, USER_REPORT_REASONS).valid, true);
});
