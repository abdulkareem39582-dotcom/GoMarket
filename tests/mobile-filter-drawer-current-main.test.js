import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/mobile-filter-drawer.css", import.meta.url), "utf8");
const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
const entry = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");

test("mobile filter trigger opens an accessible drawer without replacing existing filter controls", () => {
  assert.match(app, /const \[showMobileFilters, setShowMobileFilters\] = useState\(false\)/);
  assert.match(app, /aria-expanded=\{showMobileFilters\} aria-controls="market-filter-bar"/);
  assert.match(app, /className=\{showMobileFilters \? "market-filter-bar is-open" : "market-filter-bar"\}/);
  assert.match(app, /role=\{showMobileFilters \? "dialog" : undefined\}/);
  assert.match(app, /className="mobile-filter-apply" onClick=\{\(\) => setShowMobileFilters\(false\)\}/);
  assert.match(app, /className="saved-search-controls"/);
});

test("drawer locks background scroll, traps focus, closes with Escape and restores focus", () => {
  assert.match(app, /document\.body\.style\.overflow = "hidden"/);
  assert.match(app, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(app, /if \(event\.key === "Escape"\)/);
  assert.match(app, /if \(event\.key !== "Tab"\) return/);
  assert.match(app, /restoreTarget\.focus\(\)/);
  assert.match(app, /onClick=\{\(\) => setShowMobileFilters\(false\)\}/);
});

test("drawer styling keeps the backdrop below the sheet and contains scrolling", () => {
  assert.match(css, /\.app-shell \.market-filter-bar\.is-open[\s\S]*?position: fixed/);
  assert.match(css, /overscroll-behavior: contain/);
  assert.match(css, /\.app-shell \.filter-drawer-backdrop[\s\S]*?z-index: 1301/);
  assert.match(css, /\.app-shell \.market-filter-bar\.is-open[\s\S]*?z-index: 1302/);
  assert.match(css, /position: sticky/);
});

test("mobile drawer stylesheet is loaded and its actions are translated", () => {
  assert.match(entry, /import "\.\/mobile-filter-drawer\.css"/);
  for (const lang of ["EN", "KA", "RU"]) {
    assert.ok(i18n.includes(`Object.assign(words.${lang}`));
  }
  for (const key of ["Close filters", "Show results"]) {
    assert.ok(i18n.includes(`"${key}"`));
  }
});
