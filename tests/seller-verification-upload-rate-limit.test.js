import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller verification uploads have a server-side per-user rolling limit", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261211010000_rate_limit_seller_verification_uploads.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /create table if not exists private\.seller_verification_upload_events/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table private\.seller_verification_upload_events from public, anon, authenticated/i);
  assert.match(sql, /new\.bucket_id <> 'seller-verification'/i);
  assert.match(sql, /storage\.foldername\(new\.name\)/i);
  assert.match(sql, /auth\.uid\(\)/i);
  assert.match(sql, /pg_advisory_xact_lock/i);
  assert.match(sql, /occurred_at > now\(\) - interval '24 hours'/i);
  assert.match(sql, /recent_count >= 5/i);
  assert.match(sql, /insert into private\.seller_verification_upload_events/i);
  assert.match(sql, /before insert on storage\.objects/i);
  assert.match(sql, /when \(new\.bucket_id = 'seller-verification'\)/i);
});

test("the upload rate limit does not expose a client-callable function", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261211010000_rate_limit_seller_verification_uploads.sql", import.meta.url),
    "utf8",
  );

  assert.match(
    sql,
    /revoke all on function private\.enforce_seller_verification_upload_rate_limit\(\) from public, anon, authenticated/i,
  );
});
