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
  assert.match(app, /user_id: requestedUserId,[\s\S]*name: next\[0\]\.name,[\s\S]*filters: next\[0\]\.filters/);
  assert.match(app, /async function deleteSelectedSavedSearch\(\)/);
  assert.match(app, /\.eq\("id", requestedSearchId\)\.eq\("user_id", requestedUserId\)/);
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


test("saved-search mutations discard stale results after the signed-in account changes", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const name of ["saveCurrentSearch", "deleteSelectedSavedSearch"]) {
    const start = app.indexOf(`async function ${name}()`);
    const candidates = [
      app.indexOf("\\n  async function ", start + 10),
      app.indexOf("\\n  function ", start + 10),
    ].filter(index => index >= 0);
    const end = Math.min(...candidates);
    assert.ok(start >= 0 && Number.isFinite(end) && end > start, name + " should exist");
    const handler = app.slice(start, end);
    assert.match(handler, /const requestedUserId = user\\?\\.id \\?\\? null/);
    assert.match(handler, /const isCurrentAccount = \\(\\) => authUserIdRef\\.current === requestedUserId/);
    assert.match(handler, /if \\(!isCurrentAccount\\(\\)\\) return;/);
  }
});
