import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219013007_validate_listing_core_fields.sql", import.meta.url),
  "utf8",
);
const cleanup = await readFile(
  new URL("../supabase/migrations/20261219013029_deduplicate_listing_core_checks.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("listing title and description limits match the creation form", () => {
  assert.match(normalized, /char_length\(btrim\(title\)\) between 3 and 80/);
  assert.match(normalized, /char_length\(description\) <= 500/);
});

test("listing city and category values are constrained to supported options", () => {
  assert.match(normalized, /'batumi'.*'tbilisi'.*'kutaisi'.*'rustavi'.*'zugdidi'.*'gori'.*'poti'.*'telavi'.*'other'/);
  assert.match(normalized, /'vehicles'.*'real estate'.*'electronics'.*'home & garden'.*'fashion'.*'sports'.*'jobs'.*'services'/);
});

test("core validation migration does not duplicate existing price, condition, currency or status checks", () => {
  assert.doesNotMatch(normalized, /listings_price_nonnegative_check|listings_condition_allowed_check|listings_currency_allowed_check|listings_status_allowed_check/);
  assert.match(cleanup, /drop constraint if exists listings_price_nonnegative_check/);
});
