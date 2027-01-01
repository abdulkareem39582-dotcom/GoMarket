import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227240000_restrict_user_notification_writes.sql", import.meta.url),
  "utf8",
);
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("browser notification access is limited to SELECT and read_at updates", () => {
  assert.match(normalized, /revoke all on table public\.user_notifications from public, anon, authenticated/);
  assert.match(normalized, /grant select on table public\.user_notifications to authenticated/);
  assert.match(normalized, /grant update \(read_at\) on table public\.user_notifications to authenticated/);
});

test("only the narrow admin notification fields remain insertable", () => {
  assert.match(normalized, /grant insert \(user_id, type, title, body, listing_id, dedupe_key\) on table public\.user_notifications to authenticated/);
  assert.match(normalized, /column_name not in \('user_id', 'type', 'title', 'body', 'listing_id', 'dedupe_key'\)/);
  assert.match(normalized, /grantee in \('public', 'anon'\)/);
});

test("notification UPDATE cannot change identity, content or delivery metadata", () => {
  assert.match(normalized, /not \(grantee = 'authenticated' and column_name = 'read_at'\)/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.user_notifications/);
});

test("the marketplace only reads notifications and marks them read", () => {
  assert.match(app, /\.from\("user_notifications"\)\.update\(\{\s*read_at:/);
  assert.doesNotMatch(app, /\.from\("user_notifications"\)\.(insert|upsert)/);
});

test("admin notification creation uses only the allowed fields", () => {
  const inserts = [...admin.matchAll(/\.from\("user_notifications"\)\.insert\(\{([\s\S]*?)\}\)/g)];
  assert.ok(inserts.length >= 2, "expected moderation and verification notification flows");
  for (const [, payload] of inserts) {
    for (const field of ["user_id", "type", "title", "body"]) {
      assert.ok(payload.includes(field + ":"), "missing notification field " + field);
    }
    assert.doesNotMatch(payload, /\b(id|created_at|read_at|dedupe_key)\s*:/);
  }
});

test("migration preserves existing admin-only insert and owner read/update policies", () => {
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(normalized, /drop policy|create policy|delete from public\.user_notifications/);
});

test("notification write allowlists follow legacy column-grant cleanup", () => {
  const cleanupEnd = normalized.indexOf("$block$;");
  const insertGrant = normalized.indexOf("grant insert (user_id, type, title, body, listing_id, dedupe_key)");
  const updateGrant = normalized.indexOf("grant update (read_at)");
  assert.ok(cleanupEnd >= 0 && insertGrant > cleanupEnd && updateGrant > cleanupEnd);
});
