import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller verification browser intake is disabled at both database and Storage boundaries", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /revoke insert on table public\.seller_verification_requests[\s\S]*from public, anon, authenticated/i);
  const columnRevoke = sql.match(/revoke insert\s*\(([\s\S]*?)\)\s*on table public\.seller_verification_requests[\s\S]*?from public, anon, authenticated/i)?.[1];
  assert.ok(columnRevoke, "column-level INSERT grants must also be revoked");
  for (const column of ["id", "user_id", "document_type", "document_path", "status", "admin_note", "submitted_at", "reviewed_at", "reviewed_by"]) {
    assert.match(columnRevoke, new RegExp("\\b" + column + "\\b"), "missing column-level revoke for " + column);
  }
  assert.match(sql, /drop policy if exists "Users can submit own verification requests"\s+on public\.seller_verification_requests/i);
  assert.match(sql, /drop policy if exists "Users upload own seller verification documents"\s+on storage\.objects/i);
  assert.doesNotMatch(sql, /drop table|delete from storage\.objects|delete from public\.seller_verification_requests/i);
  assert.match(sql, /service_role workflows remain possible/i);
});
