import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("saved searches load from the account and merge guest and device copies", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /from "\.\/lib\/saved-searches\.js"/);
  assert.match(app, /mergeSavedSearches\(accountSearches, localSearches, guestSearches\)/);
  assert.match(app, /from\("saved_searches"\)/);
  assert.match(app, /getSavedSearchStorageKey\(null\)/);
  assert.match(app, /removeItem\(getSavedSearchStorageKey\(null\)\)/);
  assert.match(app, /onConflict: "user_id,filters"/);
});

test("signed-in saves and deletes are scoped to the current account", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function saveCurrentSearch\(\)/);
  assert.match(app, /user_id: user\.id,[\s\S]*name: next\[0\]\.name,[\s\S]*filters: next\[0\]\.filters/);
  assert.match(app, /async function deleteSelectedSavedSearch\(\)/);
  assert.match(app, /\.eq\("id", selectedSavedSearchId\)\.eq\("user_id", user\.id\)/);
  assert.match(app, /Search saved to your account\./);
});

test("saved-search matching alerts use existing notification UI and realtime", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261213010000_account_saved_search_alerts.sql", import.meta.url), "utf8");
  assert.match(migration, /'saved_search_match'/);
  assert.match(migration, /notify_saved_search_matches_listing/);
  assert.match(migration, /new\.status <> 'active'/);
  assert.match(migration, /user_id <> new\.user_id/);
  assert.match(migration, /saved_searches_unique_user_filters/);
  assert.match(migration, /saved_searches_user_created_idx/);
  assert.match(migration, /saved-search:/);
  assert.match(migration, /saved_count >= 10/);
  assert.match(migration, /for update to authenticated[\s\S]*with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(app, /from\("user_notifications"\)\.select\("\*"\)/);
  assert.match(app, /table: "user_notifications"/);
  assert.match(app, /if \(item\.type === "listing_expiring"\)[\s\S]*else if \(item\.listing_id\)/);
});

test("saved-search sync hints are translated into Georgian and Russian", async () => {
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(i18n, /"Saved searches sync across your devices\."\s*:\s*"შენახული ძიებები თქვენს მოწყობილობებს შორის სინქრონდება\."/);
  assert.match(i18n, /"Saved searches sync across your devices\."\s*:\s*"Сохранённые поиски синхронизируются между вашими устройствами\."/);
});
