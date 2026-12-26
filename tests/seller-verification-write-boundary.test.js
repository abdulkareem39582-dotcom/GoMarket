import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227070000_secure_seller_verification_request_writes.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("seller verification submission keeps only the three seller-controlled insert fields", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.seller_verification_requests from public, anon, authenticated"));
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes("grant insert (user_id, document_path, document_type) on table public.seller_verification_requests to authenticated"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|status|submitted_at|reviewed_at|reviewed_by|admin_note)[^)]*\)/);
});

test("browser clients cannot update or delete seller verification decisions", () => {
  assert.ok(normalized.includes("revoke insert, update, delete on table public.seller_verification_requests from public, anon, authenticated"));
  assert.doesNotMatch(normalized, /grant update\s*\(/);
  assert.doesNotMatch(normalized, /grant delete\s+on table public\.seller_verification_requests/);
});

test("document cleanup uses an admin-only locked and audited RPC", () => {
  assert.ok(normalized.includes("create or replace function public.admin_clear_seller_verification_document("));
  assert.ok(normalized.includes("p_request_id uuid, p_expected_document_path text"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("from public.admin_users a where a.user_id = v_admin_id"));
  assert.ok(normalized.includes("for update"));
  assert.ok(normalized.includes("v_request.status not in ('approved', 'rejected')"));
  assert.ok(normalized.includes("v_request.document_path is distinct from p_expected_document_path"));
  assert.ok(normalized.includes("update public.seller_verification_requests set document_path = null"));
  assert.ok(normalized.includes("'seller_verification_document_deleted'"));
  assert.ok(normalized.includes("grant execute on function public.admin_clear_seller_verification_document(uuid, text) to authenticated"));
});
