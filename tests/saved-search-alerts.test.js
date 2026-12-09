import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("saved searches are private, user-owned and alert matching listings", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261225000000_saved_search_alerts.sql", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.saved_searches/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all privileges on table public\.saved_searches from public, anon, authenticated/);
  assert.match(migration, /using \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(migration, /with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(migration, /unique \(user_id, filters\)/);
  assert.match(migration, /security definer[\s\S]*set search_path = ''/);
  assert.match(migration, /new\.status <> 'active'/);
  assert.match(migration, /v_saved_search\.user_id <> new\.user_id/);
  assert.match(migration, /v_filters->>'category'/);
  assert.match(migration, /v_filters->>'city'/);
  assert.match(migration, /v_filters->>'condition'/);
  assert.match(migration, /v_filters->>'currency'/);
  assert.match(migration, /v_filters->>'minPrice'/);
  assert.match(migration, /v_filters->>'maxPrice'/);
  assert.match(migration, /regexp_split_to_array\(v_query/);
  assert.match(migration, /'saved_search_match'/);
  assert.match(migration, /on conflict \(dedupe_key\)/);
  assert.match(migration, /after insert or update of status on public\.listings/);
});

test("marketplace UI saves, restores and deletes a user's saved searches", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /from\("saved_searches"\)/);
  assert.match(app, /async function saveCurrentSearch\(\)/);
  assert.match(app, /onConflict: "user_id,filters"/);
  assert.match(app, /function applySavedSearch\(savedSearch\)/);
  assert.match(app, /async function deleteSavedSearch\(savedSearch\)/);
  assert.match(app, /ui\("Save this search"\)/);
  assert.match(app, /ui\("Saved searches"\)/);
  assert.match(app, /saved_searches/);
  assert.match(app, /setFilterCurrency\(filters\.currency \|\| "All"\)/);
});

test("saved-search controls are translated into Georgian and Russian", () => {
  assert.equal(translate("EN", "Save this search"), "Save this search");
  assert.equal(translate("KA", "Save this search"), "ძიების შენახვა");
  assert.equal(translate("RU", "Save this search"), "Сохранить поиск");
  assert.equal(translate("KA", "Saved searches"), "შენახული ძიებები");
  assert.equal(translate("RU", "Saved searches"), "Сохранённые поиски");
});
