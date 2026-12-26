import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227010000_require_identity_document_before_seller_approval.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("seller verification approval requires a non-empty identity document reference", () => {
  assert.match(
    normalized,
    /if p_status = 'approved' and nullif\(pg_catalog\.btrim\(v_request\.document_path\), ''\) is null then raise exception/,
  );
  assert.ok(normalized.includes("an identity document must be attached before approval"));
});

test("seller verification decision remains admin-only and pending-only", () => {
  assert.ok(normalized.includes("auth.uid()"));
  assert.ok(normalized.includes("from public.admin_users"));
  assert.ok(normalized.includes("v_request.status <> 'pending'"));
  assert.ok(normalized.includes("reviewed_by = v_admin_id"));
});

test("approval decision and audit event remain in the same transaction", () => {
  const updateIndex = normalized.indexOf("update public.seller_verification_requests");
  const auditIndex = normalized.indexOf("insert into public.admin_audit_logs");
  assert.ok(updateIndex >= 0 && auditIndex > updateIndex);
  assert.ok(normalized.includes("begin;"));
  assert.ok(normalized.includes("commit;"));
});

test("RPC execution is restricted to authenticated callers", () => {
  assert.ok(normalized.includes("revoke all on function public.admin_review_seller_verification(uuid, text, text) from public, anon, service_role"));
  assert.ok(normalized.includes("grant execute on function public.admin_review_seller_verification(uuid, text, text) to authenticated"));
});
