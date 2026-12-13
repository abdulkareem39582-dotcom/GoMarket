import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261214000000_admin_direct_write_hardening.sql", import.meta.url),
  "utf8",
);

test("admin listing moderation has no direct UPDATE route while seller edits remain column-scoped", () => {
  assert.match(migration, /drop policy if exists "Admins can moderate listings" on public\.listings/i);
  assert.match(migration, /revoke update on table public\.listings from public, anon, authenticated/i);
  assert.match(migration, /grant update \([\s\S]*title[\s\S]*price[\s\S]*city[\s\S]*category[\s\S]*condition[\s\S]*description[\s\S]*photo_urls[\s\S]*status[\s\S]*details[\s\S]*expires_at[\s\S]*currency[\s\S]*\) on table public\.listings to authenticated/i);
  assert.doesNotMatch(migration, /grant update on table public\.listings/i);
});

test("admin support-ticket changes revoke table and legacy column-level UPDATE grants", () => {
  assert.match(migration, /drop policy if exists "Admins respond to support tickets" on public\.support_tickets/i);
  assert.match(migration, /revoke update on table public\.support_tickets from public, anon, authenticated/i);
  assert.match(migration, /revoke update \(status, admin_reply, updated_at\)\s+on table public\.support_tickets\s+from public, anon, authenticated/i);
  // Keep the check within a single SQL statement so an earlier listings grant
  // cannot accidentally satisfy the pattern across statement boundaries.
  assert.doesNotMatch(migration, /grant update\b[^;]*\bon table public\.support_tickets/i);
});
