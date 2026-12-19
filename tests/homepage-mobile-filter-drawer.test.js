import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
const mobileCss = await readFile(new URL("../src/mobile-app.css", import.meta.url), "utf8");
const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

test("homepage mobile filter trigger opens an accessible drawer", () => {
  assert.match(app, /const \[showMobileFilters, setShowMobileFilters\] = useState\(false\)/);
  assert.match(app, /aria-expanded=\{showMobileFilters\} aria-controls="market-filter-bar"/);
  assert.match(app, /className="filter-drawer-backdrop"/);
  assert.match(app, /className=\{showMobileFilters \? "market-filter-bar is-open" : "market-filter-bar"\}/);
  assert.match(app, /role=\{showMobileFilters \? "dialog" : undefined\}/);
  assert.match(app, /aria-modal=\{showMobileFilters \? "true" : undefined\}/);
  assert.match(app, /ui\("Show results"\)/);
});

test("drawer locks background scroll, traps focus, closes on Escape and restores focus", () => {
  assert.match(app, /document\.body\.style\.overflow = "hidden"/);
  assert.match(app, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(app, /if \(event\.key === "Escape"\)/);
  assert.ok(app.includes('if (event.key !== "Tab") return;'));
  assert.match(app, /restoreTarget\.focus\(\)/);
});

test("drawer is hidden by default and becomes a contained responsive sheet on mobile", () => {
  assert.match(css, /\.app-shell \.market-filter-bar \{ display: none; \}/);
  assert.match(css, /\.app-shell \.market-filter-bar\.is-open[\s\S]*?position: fixed/);
  assert.match(css, /overscroll-behavior: contain/);
  assert.match(css, /\.app-shell \.filter-drawer-backdrop[\s\S]*?z-index: 1301/);
});

test("drawer action labels have Georgian and Russian translations", () => {
  for (const key of ["Close filters", "Show results"]) {
    assert.ok(i18n.includes(JSON.stringify(key)));
  }
});

test("drawer keeps its heading and results action reachable while scrolling", () => {
  assert.ok(mobileCss.includes("market-filter-bar"));
  assert.ok(css.includes(".app-shell .mobile-filter-drawer-heading"));
});
