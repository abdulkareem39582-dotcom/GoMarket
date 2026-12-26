import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219030131_require_reviewed_seller_document_before_delete.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("identity documents can be deleted only by the admin who reviewed the request", () => {
  assert.ok(normalized.includes("create policy \"admins delete reviewed seller verification documents\""));
  assert.ok(normalized.includes("for delete to authenticated"));
  assert.ok(normalized.includes("bucket_id = 'seller-verification'"));
  assert.ok(normalized.includes("from public.admin_users"));
  assert.ok(normalized.includes("r.status in ('approved', 'rejected')"));
  assert.ok(normalized.includes("r.reviewed_by = (select auth.uid())"));
  assert.ok(normalized.includes("r.reviewed_at is not null"));
  assert.ok(normalized.includes("r.document_path = objects.name"));
});
