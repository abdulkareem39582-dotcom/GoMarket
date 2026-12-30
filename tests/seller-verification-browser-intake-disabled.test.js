import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller verification browser intake is disabled at both database and Storage boundaries", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /revoke insert on table public\.seller_verification_requests[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /revoke insert\s*\([\s\S]*id,[\s\S]*user_id,[\s\S]*document_path,[\s\S]*document_type,[\s\S]*status,[\s\S]*admin_note,[\s\S]*submitted_at,[\s\S]*reviewed_at,[\s\S]*reviewed_by[\s\S]*\)\s*on table public\.seller_verification_requests[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /drop policy if exists "Users can submit own verification requests"\s+on public\.seller_verification_requests/i);
  assert.match(sql, /drop policy if exists "Users upload own seller verification documents"\s+on storage\.objects/i);
  assert.doesNotMatch(sql, /drop table|delete from storage\.objects|delete from public\.seller_verification_requests/i);
  assert.match(sql, /service_role workflows remain possible/i);
});
