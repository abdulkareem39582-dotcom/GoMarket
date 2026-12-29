import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql", import.meta.url),
  "utf8",
);

test("listing photo deletion checks every listing reference and preserves legacy paths", () => {
  assert.match(migration, /listing_photo_guard\.can_delete_unreferenced_listing_photo/);
  assert.match(migration, /listing_photo_guard\.listing_photo_storage_paths\(listing\.photo_urls, listing\.details\)/);
  assert.match(migration, /unnest\(coalesce\(listing\.photo_urls, array\[\]::text\[\]\)\)/);
  assert.match(migration, /strpos\(coalesce\(listing\.details, '\{\}'::jsonb\)::text, p_name\) > 0/);
});

test("profile avatar references prevent deletion and avatar writes are ownership-checked", () => {
  assert.match(migration, /from public\.profiles as profile/);
  assert.match(migration, /profile\.avatar_url/);
  assert.match(migration, /guard_profile_avatar_reference_change/);
  assert.match(migration, /A profile avatar must be stored in the profile owner folder/);
  assert.match(migration, /The profile avatar object is no longer available/);
  assert.match(migration, /before insert or update of avatar_url/);
});

test("listing writes, avatar writes and Storage deletion share advisory locks", () => {
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /listing-photos:'/);
  assert.match(migration, /before insert or update of photo_urls, details/);
  assert.match(migration, /before insert or update of avatar_url/);
});

test("Storage deletion remains owner-folder scoped and uses a narrow authenticated policy", () => {
  assert.match(migration, /coalesce\(\(storage\.foldername\(p_name\)\)\[1\], ''\) <> v_user_id::text/);
  assert.match(migration, /bucket_id = 'listing-photos'/);
  assert.match(migration, /to authenticated/);
  assert.match(migration, /grant execute on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\)\s+to authenticated/);
  assert.match(migration, /revoke all on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\)\s+from public, anon, authenticated, service_role/);
});

test("the migration uses a forward-only id and does not mutate listing or Storage data", () => {
  assert.doesNotMatch(migration, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(migration, /delete\s+from\s+(public\.listings|storage\.objects)/i);
  assert.doesNotMatch(migration, /truncate\s+/i);
});


test("privileged photo-reference helpers use fixed search paths and postgres ownership", () => {
  for (const name of [
    "guard_listing_photo_reference_changes",
    "can_delete_unreferenced_listing_photo",
    "guard_profile_avatar_reference_change"
  ]) {
    const start = migration.indexOf("create or replace function listing_photo_guard." + name);
    const end = migration.indexOf("$function$;", start);
    assert.ok(start >= 0 && end > start, name + " definition");
    const definition = migration.slice(start, end);
    assert.match(definition, /security definer/i);
    assert.match(definition, /set search_path = ''/);
    const alterStart = migration.indexOf("alter function listing_photo_guard." + name);
    const alterEnd = migration.indexOf(";", alterStart);
    assert.ok(alterStart >= 0 && alterEnd > alterStart);
    assert.ok(migration.slice(alterStart, alterEnd).includes("owner to postgres"));
  }
});


test("listing photo path helper sorts paths for deterministic advisory-lock acquisition", () => {
  assert.match(
    migration,
    /array_agg\(distinct listing_photo_guard\.decode_url_path\(paths\.path\) order by listing_photo_guard\.decode_url_path\(paths\.path\)\)/
  );
  const listingGuardStart = migration.indexOf("create or replace function listing_photo_guard.guard_listing_photo_reference_changes");
  const listingGuardEnd = migration.indexOf("$function$;", listingGuardStart);
  const listingGuard = migration.slice(listingGuardStart, listingGuardEnd);
  assert.match(listingGuard, /array_agg\(paths\.path order by paths\.path\)/);
  assert.match(listingGuard, /unnest\(v_old_paths \|\| v_new_paths\)/);
  assert.match(listingGuard, /foreach v_path in array v_lock_paths loop/);
  assert.match(listingGuard, /foreach v_path in array v_new_paths loop/);
  assert.match(listingGuard, /pg_advisory_xact_lock/);
});


test("new listing photo references must belong to the listing owner folder", () => {
  assert.match(migration, /storage\.foldername\(v_path\)\)\[1\], ''\) <> new\.user_id::text/);
  assert.match(migration, /array_length\(storage\.foldername\(v_path\), 1\), 0\) <> 1/);
  assert.match(migration, /Listing photos must be stored in the listing owner folder/);
  assert.match(migration, /if not \(v_path = any\(v_old_paths\)\) then/);
});

test("percent-encoded listing and avatar URLs are decoded before Storage reference checks", () => {
  assert.match(migration, /create or replace function listing_photo_guard\.decode_url_path\(p_value text\)/);
  assert.match(migration, /pg_catalog\.decode\(v_hex, 'hex'\)/);
  assert.match(migration, /listing_photo_guard\.decode_url_path\(paths\.path\)/);
  assert.match(migration, /listing_photo_guard\.decode_url_path\(\(pg_catalog\.regexp_match\([\s\S]*?new\.avatar_url/);
});


test("percent decoder is complete, immutable, and preserves literal plus signs", () => {
  const start = migration.indexOf("create or replace function listing_photo_guard.decode_url_path");
  const end = migration.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "decoder definition is complete");
  const decoder = migration.slice(start, end);
  assert.match(decoder, /language plpgsql[\s\S]*?immutable[\s\S]*?strict[\s\S]*?parallel safe/);
  assert.ok(decoder.includes("if v_hex ~ '^[0-9A-Fa-f]{2}$' then"));
  assert.ok(decoder.includes("pg_catalog.decode(v_hex, 'hex')"));
  assert.ok(decoder.includes("pg_catalog.convert_to(v_character, 'UTF8')"));
  assert.ok(decoder.includes("pg_catalog.convert_from(v_result, 'UTF8')"));
  assert.match(decoder, /v_index := v_index \+ 3;[\s\S]*?continue;[\s\S]*?end loop;[\s\S]*?return/);
  assert.ok(decoder.includes("literal in a URL path"));
  assert.ok(migration.includes("alter function listing_photo_guard.decode_url_path(text) owner to postgres"));
  assert.match(migration, /revoke all on function listing_photo_guard\.decode_url_path\(text\)[\s\S]*?from public, anon, authenticated, service_role/);
});


test("shared-photo migration has balanced function bodies and no orphaned duplicate tail", () => {
  assert.equal((migration.match(/\$function\$/g) || []).length, 10);
  assert.equal((migration.match(/create or replace function listing_photo_guard\./g) || []).length, 5);
  assert.doesNotMatch(migration, /^\s*then\s*$/m);
  assert.doesNotMatch(migration, /create or replace function listing_photo_guard\.listing_photo_storage_paths[\s\S]*create or replace function listing_photo_guard\.listing_photo_storage_paths/);
});


test("Storage deletion guard detects percent-encoded profile-avatar references", () => {
  const start = migration.indexOf("create or replace function listing_photo_guard.can_delete_unreferenced_listing_photo");
  const end = migration.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start);
  const guard = migration.slice(start, end);
  assert.match(guard, /decode_url_path\(\(pg_catalog\.regexp_match\([\s\S]*?profile\.avatar_url[\s\S]*?\)\)\[1\]\) = p_name/);
  assert.match(guard, /strpos\(coalesce\(profile\.avatar_url, ''\), p_name\) > 0/);
});


test("PostgreSQL smoke exercises decoded path behavior and invalid UTF-8 rejection", async () => {
  const assertions = await readFile(
    new URL("../scripts/ci/listing-photo-guard-assertions.sql", import.meta.url),
    "utf8",
  );
  assert.match(assertions, /decode_url_path\('owner\/a%20b\.jpg'\)/);
  assert.match(assertions, /decode_url_path\('owner\/%E2%82%AC\.jpg'\)/);
  assert.match(assertions, /decode_url_path\('owner\/a\+b\.jpg'\)/);
  assert.match(assertions, /decode_url_path\('owner\/a%2G\.jpg'\)/);
  assert.match(assertions, /decode_url_path\('owner\/%FF\.jpg'\)/);
  assert.match(assertions, /listing_photo_storage_paths\(/);
  assert.match(assertions, /insert into auth\.users/);
  assert.match(assertions, /update public\.listings[\s\S]*photo_urls = array\[v_photo_url\]/);
  assert.match(assertions, /update public\.profiles set avatar_url = v_photo_url/);
  assert.match(assertions, /A photo referenced by a listing was considered deletable/);
  assert.match(assertions, /A photo referenced by a profile avatar was considered deletable/);
  assert.match(assertions, /An unreferenced owner photo was not eligible for deletion/);
});
