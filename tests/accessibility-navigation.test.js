import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

test("keyboard users can skip navigation and reach the main content", () => {
  assert.match(app, /className="skip-link" href="#main-content"/);
  assert.match(app, /<main id="main-content" tabIndex="-1">/);
  assert.match(css, /\.app-shell \.skip-link:focus/);
  for (const lang of ["EN", "KA", "RU"]) assert.match(i18n, new RegExp('words\\.' + lang + '\\["Skip to main content"\\]'));
});

test("brand links return to the homepage instead of jumping to the top of the current page", () => {
  assert.doesNotMatch(app, /className="brand(?: footer-brand)?" href="#"/);
  assert.match(app, /className="brand" href="\/" aria-label=/);
});

test("listing details dialog has an accessible name", () => {
  assert.match(app, /className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="listing-detail-title"/);
  assert.match(app, /<h2 id="listing-detail-title">\{selectedListing\.title\}<\/h2>/);
});

test("notification control identifies the popover it opens", () => {
  assert.match(app, /aria-expanded=\{showNotifications\} aria-controls="notification-popover"/);
  assert.match(app, /id="notification-popover" role="region" aria-label=\{ui\("Notifications"\)\}/);
});

test("reduced-motion preference disables transitions and long-running animations", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation-duration: 0\.01ms/);
  assert.match(css, /\.app-shell\.gm-reduced-motion[\s\S]*?transition-duration: 0\.01ms/);
});
