import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227020000_require_recent_seller_document_access_before_review.sql", import.meta.url),
  "utf8",
);
const adminUi = await readFile(
  new URL("../src/AdminDashboard.jsx", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("document access audit is append-only and not directly writable by browser roles", () => {
  assert.ok(normalized.includes("seller_verification_document_accesses"));
  assert.ok(normalized.includes("revoke all on public.seller_verification_document_accesses from public, anon, authenticated, service_role"));
  assert.ok(normalized.includes("grant select on public.seller_verification_document_accesses to authenticated"));
  assert.ok(normalized.includes("before update or delete on public.seller_verification_document_accesses"));
});

test("admin access RPC verifies administrator, pending request, exact path and real private object", () => {
  assert.ok(normalized.includes("admin_record_seller_verification_document_access"));
  assert.ok(normalized.includes("from public.admin_users"));
  assert.ok(normalized.includes("v_request.status <> 'pending'"));
  assert.ok(normalized.includes("v_request.document_path is distinct from p_expected_document_path"));
  assert.ok(normalized.includes("from storage.objects o"));
  assert.ok(normalized.includes("o.bucket_id = 'seller-verification'"));
});

test("review decision requires an existing object and recent same-admin access to the same request/path", () => {
  assert.ok(normalized.includes("the private identity document no longer exists"));
  assert.ok(normalized.includes("a.request_id = p_request_id"));
  assert.ok(normalized.includes("a.admin_id = v_admin_id"));
  assert.ok(normalized.includes("a.document_path = v_request.document_path"));
  assert.ok(normalized.includes("a.accessed_at >= pg_catalog.clock_timestamp() - interval '15 minutes'"));
  assert.ok(normalized.includes("open the current identity document before recording a decision"));
});

test("admin UI records document access before exposing the signed URL", () => {
  const signedUrl = adminUi.indexOf(".createSignedUrl(request.document_path, 60)");
  const accessRecord = adminUi.indexOf('"admin_record_seller_verification_document_access"');
  const exposeUrl = adminUi.indexOf("documentWindow.location.href = data.signedUrl");
  assert.ok(signedUrl >= 0 && accessRecord > signedUrl && exposeUrl > accessRecord);
  assert.ok(adminUi.includes("documentWindow.close()"));
});
