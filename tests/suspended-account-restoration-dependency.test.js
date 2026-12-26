import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const moderationFoundation = await readFile(
  new URL("../supabase/migrations/20261210000000_seller_trust_moderation.sql", import.meta.url),
  "utf8",
);
const suspendedActivation = await readFile(
  new URL("../supabase/migrations/20261227141000_restore_suspended_listing_activation_guard.sql", import.meta.url),
  "utf8",
);
const normalize = (sql) => sql.replace(/\s+/g, " ").toLowerCase();

test("account restoration schema is a prerequisite for suspended-listing protection", () => {
  const sql = normalize(moderationFoundation);
  assert.ok(sql.includes("check (status in ('active','suspended','permanently_banned'))"));
  assert.ok(sql.includes("(status in ('active','permanently_banned') and suspended_until is null)"));
  assert.ok(sql.includes("create or replace function public.apply_user_moderation("));
  assert.ok(sql.includes("set status='active',suspended_until=null"));
});

test("suspension and listing activation serialize on the same per-user advisory lock", () => {
  const foundation = normalize(moderationFoundation);
  const guard = normalize(suspendedActivation);
  assert.match(foundation, /pg_catalog\.pg_advisory_xact_lock\(\s*pg_catalog\.hashtextextended\(p_target_user_id::text,\s*0\)\s*\)/);
  assert.match(guard, /pg_catalog\.pg_advisory_xact_lock\(\s*pg_catalog\.hashtextextended\(new\.user_id::text,\s*0\)\s*\)/);
  assert.ok(guard.includes("m.status = 'permanently_banned'"));
  assert.ok(guard.includes("(m.status = 'suspended' and m.suspended_until > pg_catalog.now())"));
});
