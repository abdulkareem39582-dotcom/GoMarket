import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const cssSource = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
const i18nSource = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

test("mobile listing filters open as an accessible drawer and can be dismissed", () => {
  assert.match(appSource, /const \[showMobileFilters, setShowMobileFilters\] = useState\(false\)/);
  assert.match(appSource, /aria-expanded=\{showMobileFilters\} aria-controls="market-filter-bar"/);
  assert.match(appSource, /className="filter-drawer-backdrop"/);
  assert.match(appSource, /className=\{showMobileFilters \? "market-filter-bar is-open" : "market-filter-bar"\}/);
  assert.match(appSource, /onClick=\{\(\) => setShowMobileFilters\(false\)\} aria-label=\{ui\("Close filters"\)\}/);
  assert.match(appSource, /ui\("Show results"\)/);
  assert.match(appSource, /event\.key === "Escape"/);
});

test("mobile filter drawer locks background scroll and restores it on close", () => {
  assert.match(appSource, /document\.body\.style\.overflow = "hidden"/);
  assert.match(appSource, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(appSource, /window\.removeEventListener\("keydown", handleFilterKeyDown\)/);
});

test("mobile filter drawer has a contained responsive panel and backdrop", () => {
  assert.match(cssSource, /@media \(max-width: 680px\)[\s\S]*?\.market-filter-bar\.is-open[\s\S]*?position: fixed/);
  assert.match(cssSource, /overscroll-behavior: contain/);
  assert.match(cssSource, /\.filter-drawer-backdrop[\s\S]*?z-index: 1200/);
  assert.match(cssSource, /\.mobile-filter-apply[\s\S]*?background: #16734c/);
});

test("mobile filter drawer controls are translated into Georgian and Russian", () => {
  for (const key of ["Close filters", "Show results"]) assert.ok(i18nSource.includes(`words.KA["${key}"]`));
  for (const key of ["Close filters", "Show results"]) assert.ok(i18nSource.includes(`words.RU["${key}"]`));
});

test("mobile filter drawer exposes dialog semantics and traps/restores keyboard focus", () => {
  assert.match(appSource, /role=\{showMobileFilters \? "dialog" : undefined\}/);
  assert.match(appSource, /aria-modal=\{showMobileFilters \? "true" : undefined\}/);
  assert.match(appSource, /aria-labelledby=\{showMobileFilters \? "mobile-filter-drawer-title" : undefined\}/);
  assert.match(appSource, /if \(event\.key !== "Tab"\) return/);
  assert.match(appSource, /restoreTarget\.focus\(\)/);
  assert.match(appSource, /mobileFilterTriggerRef/);
});
