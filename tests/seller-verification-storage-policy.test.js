import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller verification document deletion is limited to the request reviewer", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261210220358_restrict_seller_verification_document_deletion.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /drop policy if exists "Admins delete reviewed seller verification documents"/);
  assert.match(sql, /on storage\.objects\s+for delete\s+to authenticated/i);
  assert.match(sql, /bucket_id = 'seller-verification'/);
  assert.match(sql, /public\.admin_users/);
  assert.match(sql, /r\.document_path = storage\.objects\.name/);
  assert.match(sql, /r\.status in \('approved', 'rejected'\)/);
  assert.match(sql, /r\.reviewed_by = \(select auth\.uid\(\)\)/);
  assert.match(sql, /r\.reviewed_at is not null/);
});

test("deletion policy requires a matching reviewed request as well as admin membership", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261210220358_restrict_seller_verification_document_deletion.sql", import.meta.url),
    "utf8",
  );
  const policy = sql.split("create policy")[1] ?? "";

  assert.match(policy, /public\.admin_users/);
  assert.match(policy, /public\.seller_verification_requests/);
  assert.match(policy, /r\.reviewed_by = \(select auth\.uid\(\)\)/);
  assert.match(policy, /r\.status in \('approved', 'rejected'\)/);
});

test("identity verification submission always releases its loading state after request failures", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submitVerificationRequest(event)");
  const end = source.indexOf("async function loadProfile()", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /try \{/);
  assert.match(handler, /catch \{/);
  assert.match(handler, /finally \{[\s\S]*setVerificationSubmitting\(false\)/);
  assert.match(handler, /Could not submit your verification request\. Please try again\./);
  assert.match(handler, /seller-verification"\)\.remove\(\[path\]\)/);
});


test("seller verification rejects empty files and prevents duplicate submissions", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /const verificationSubmitInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function submitVerificationRequest(event)");
  const end = source.indexOf("async function loadProfile()", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /verificationSubmitInFlightRef\.current\) return/);
  assert.match(handler, /verificationSubmitInFlightRef\.current = true/);
  assert.match(handler, /verificationFile\.size <= 0/);
  assert.match(handler, /finally \{[\s\S]*verificationSubmitInFlightRef\.current = false/);
});

test("seller verification binds requests to the initiating account and cleans up failed uploads", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submitVerificationRequest(event)");
  const end = source.indexOf("async function loadProfile()", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /user_id: ownerId/);
  assert.match(handler, /currentReviewContextRef\.current\.reviewerId === ownerId/);
  assert.match(handler, /if \(!isCurrentContext\(\)\)[\s\S]*cleanupUnsubmittedUpload\(\)/);
  assert.match(handler, /if \(insertError\)[\s\S]*cleanupUnsubmittedUpload\(\)/);
  assert.match(handler, /catch \{[\s\S]*cleanupUnsubmittedUpload\(\)/);
});
