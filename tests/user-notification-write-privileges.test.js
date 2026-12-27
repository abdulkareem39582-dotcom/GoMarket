import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227240000_restrict_user_notification_writes.sql", import.meta.url),
  "utf8",
);
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("browser clients can only read notifications and update their read timestamp", () => {
  assert.match(normalized, /revoke all on table public\.user_notifications from public, anon, authenticated/);
  assert.match(normalized, /grant select on table public\.user_notifications to authenticated/);
  assert.match(normalized, /grant update \(read_at\) on table public\.user_notifications to authenticated/);
});

test("legacy column-level notification INSERT and broad UPDATE grants are removed", () => {
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /not \(grantee = 'authenticated' and column_name = 'read_at'\)/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.user_notifications/);
});

test("the frontend only marks notifications read and never inserts or edits notification content", () => {
  assert.match(app, /\.from\("user_notifications"\)\.update\(\{\s*read_at:/);
  assert.doesNotMatch(app, /\.from\("user_notifications"\)\.(insert|upsert)/);
  assert.doesNotMatch(app, /\.from\("user_notifications"\)\.update\(\{[^}]*\b(title|body|user_id|type|listing_id)\s*:/s);
});

test("migration leaves notification data and RLS policies untouched", () => {
  assert.match(normalized, /begin;/);
  assert.match(normalized, /commit;/);
  assert.doesNotMatch(normalized, /drop policy|create policy|insert into public\.user_notifications|update public\.user_notifications|delete from public\.user_notifications/);
});
