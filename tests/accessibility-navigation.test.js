import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

test("keyboard users can skip navigation and reach the main content", () => {
  assert.match(app, /className="skip-to-content" href="#main-content"/);
  assert.match(app, /<main id="main-content" tabIndex=\{-1\}>/);
  assert.match(css, /\.app-shell \.skip-to-content:focus/);
  assert.match(i18n, /"Skip to main content"/);
});

test("brand links return to the homepage", () => {
  assert.match(app, /className="brand" href="\/" aria-label=\{ui\("GoMarket home"\)\}/);
});

test("listing details and notifications expose accessible dialog and region names", () => {
  assert.match(app, /className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-modal-title"/);
  assert.match(app, /<h2 id="detail-modal-title">\{selectedListing\.title\}/);
  assert.match(app, /aria-expanded=\{showNotifications\} aria-controls="notification-popover"/);
  assert.match(app, /id="notification-popover" className="notification-popover" role="region" aria-label=\{ui\("Notifications"\)\}/);
});

test("reduced-motion preference disables transitions and long-running animations", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation-duration: 0\.01ms/);
  assert.match(app, /accessibilityMotion \? "gm-reduced-motion"/);
});
