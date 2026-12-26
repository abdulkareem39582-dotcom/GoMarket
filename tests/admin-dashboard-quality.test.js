import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");

test("admin dashboard can be refreshed without leaving the dashboard", () => {
  assert.match(admin, /onClick=\{\(\) => loadDashboard\(\)\} disabled=\{loading\} aria-label=\{t\("Refresh dashboard"\)\}/);
});

test("admin search field has an explicit accessible label", () => {
  assert.match(admin, /className="admin-search" aria-label=\{t\("Search admin records"\)\}/);
});

test("admin listing currency uses the listing's stored currency and locale", () => {
  assert.match(admin, /formatListingPrice\(listing\.price, listing\.currency, language\)/);
  assert.ok(!admin.includes("toLocaleString()} ₾"));
});

test("admin listing search shows a useful empty state", () => {
  assert.match(admin, /No listings match your search\./);
});

test("admin refresh and search labels are translated in Georgian and Russian", () => {
  for (const key of ["Refresh", "Refresh dashboard", "Search admin records", "No listings match your search."]) {
    assert.ok(translations.includes(JSON.stringify(key)));
  }
  assert.match(translations, /"Refresh dashboard": "პანელის განახლება"/);
  assert.match(translations, /"Refresh dashboard": "Обновить панель"/);
});

test("admin pagination remains responsive on narrow screens", () => {
  assert.match(styles, /\.admin-pagination[\s\S]*?display: flex/);
  assert.match(styles, /@media \(max-width: 480px\)[\s\S]*?\.admin-pagination/);
});
