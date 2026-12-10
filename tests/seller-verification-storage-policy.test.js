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
