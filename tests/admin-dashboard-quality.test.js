import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");

test("admin dashboard can be refreshed without leaving the dashboard", () => {
  assert.match(admin, /onClick=\{\(\) => loadDashboard\(\)\} disabled=\{loading\}/);
  assert.match(admin, /aria-label=\{t\("Refresh dashboard"\)\}/);
});

test("admin search field has an explicit accessible label", () => {
  assert.match(admin, /className="admin-search" aria-label=\{t\("Search admin records"\)\}/);
});

test("admin listing rows display the listing's actual currency", () => {
  assert.match(admin, /Number\(listing\.price \|\| 0\)\.toLocaleString\(\) \}\s*\{listing\.currency \|\| "GEL"\}/);
  assert.doesNotMatch(admin, /Number\(listing\.price \|\| 0\)\.toLocaleString\(\) \} ₾/);
});

test("admin listing search shows a useful empty state", () => {
  assert.match(admin, /No listings match your search\./);
});

test("admin refresh and search labels are translated in Georgian and Russian", () => {
  for (const key of ["Refresh", "Refresh dashboard", "Search admin records", "No listings match your search."]) {
    assert.ok(translations.includes('words.KA["' + key + '"]'));
    assert.ok(translations.includes('words.RU["' + key + '"]'));
  }
});

test("admin heading actions remain usable on narrow screens", () => {
  assert.match(styles, /\.admin-heading-actions\s*\{[^}]*display:\s*flex/);
  assert.match(styles, /@media \(max-width: 480px\) \{ \.admin-heading-actions/);
});
