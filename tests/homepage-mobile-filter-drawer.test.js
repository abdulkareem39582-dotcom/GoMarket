import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const cssSource = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
const mobileAppCssSource = await readFile(new URL("../src/mobile-app.css", import.meta.url), "utf8");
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
  assert.match(cssSource, /\.app-shell \.filter-drawer-backdrop[\s\S]*?z-index: 1301/);
});

test("drawer action labels have Georgian and Russian translations", () => {
  for (const key of ["Close filters", "Show results"]) {
    assert.ok(i18nSource.includes(`words.KA["${key}"]`));
    assert.ok(i18nSource.includes(`words.RU["${key}"]`));
  }
});

test("mobile filter drawer keeps its heading and results action reachable while scrolling", () => {
  assert.match(cssSource, /\.app-shell \.mobile-filter-drawer-heading \{[\s\S]*?position: sticky/);
  assert.match(cssSource, /\.app-shell \.mobile-filter-apply \{[\s\S]*?position: sticky[\s\S]*?min-height: 48px/);
});

test("narrow phones use a single-column filter drawer", () => {
  assert.match(cssSource, /@media \(max-width: 380px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});


test("mobile filter drawer and backdrop sit above the fixed bottom navigation", () => {
  assert.match(mobileAppCssSource, /\.mobile-bottom-nav\{z-index:1300\}/);
  assert.match(cssSource, /\.app-shell \.filter-drawer-backdrop[\s\S]*?z-index: 1301/);
  assert.match(cssSource, /\.app-shell \.market-filter-bar\.is-open[\s\S]*?z-index: 1302/);
});

test("mobile homepage hero and trust strip stack into readable single-column layouts", () => {
  assert.match(cssSource, /@media \(max-width: 680px\)[\\s\\S]*?\.app-shell \.hero \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(cssSource, /\.app-shell \.trust-strip \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(cssSource, /\.app-shell \.trust-strip > div \{ border-right: 0; border-bottom: 1px solid var\(--gm-line\); \}/);
});
