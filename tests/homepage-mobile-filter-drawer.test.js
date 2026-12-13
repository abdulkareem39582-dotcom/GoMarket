import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const cssSource = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
const i18nSource = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

test("homepage mobile filter trigger opens an accessible drawer", () => {
  assert.match(appSource, /const \[showMobileFilters, setShowMobileFilters\] = useState\(false\)/);
  assert.match(appSource, /aria-expanded=\{showMobileFilters\} aria-controls="market-filter-bar"/);
  assert.match(appSource, /className="filter-drawer-backdrop"/);
  assert.match(appSource, /className=\{showMobileFilters \? "market-filter-bar is-open" : "market-filter-bar"\}/);
  assert.match(appSource, /role=\{showMobileFilters \? "dialog" : undefined\}/);
  assert.match(appSource, /aria-modal=\{showMobileFilters \? "true" : undefined\}/);
  assert.match(appSource, /ui\("Show results"\)/);
});

test("drawer locks background scroll, traps focus, closes on Escape and restores focus", () => {
  assert.match(appSource, /document\.body\.style\.overflow = "hidden"/);
  assert.match(appSource, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(appSource, /if \(event\.key === "Escape"\)/);
  assert.ok(appSource.includes('if (event.key !== "Tab") return;'));
  assert.match(appSource, /restoreTarget\.focus\(\)/);
});

test("drawer is hidden by default and becomes a contained responsive sheet on mobile", () => {
  assert.match(cssSource, /\.app-shell \.market-filter-bar \{ display: none; \}/);
  assert.match(cssSource, /\.app-shell \.market-filter-bar\.is-open[\s\S]*?position: fixed/);
  assert.match(cssSource, /overscroll-behavior: contain/);
  assert.match(cssSource, /\.app-shell \.filter-drawer-backdrop[\s\S]*?z-index: 1200/);
});

test("drawer action labels have Georgian and Russian translations", () => {
  for (const key of ["Close filters", "Show results"]) {
    assert.ok(i18nSource.includes(`words.KA["${key}"]`));
    assert.ok(i18nSource.includes(`words.RU["${key}"]`));
  }
});
