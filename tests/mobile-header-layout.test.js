import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");

test("mobile header has no overflow menu and exposes all account actions directly", () => {
  assert.doesNotMatch(app, /mobile-more-trigger|mobile-more-menu|showMobileMenu/);
  assert.match(app, /className="[^"]*messages-button/);
  assert.match(app, /className="[^"]*notification-button/);
  assert.match(app, /className="[^"]*install-app-button/);
  assert.match(app, /ui\("My profile"\)/);
  assert.match(app, /ui\("My Ads"\)/);
  assert.match(app, /ui\("Log in \/ Sign up"\)/);
  assert.match(app, /aria-label=\{ui\("City"\)\}/);
  assert.match(app, /aria-label=\{ui\("Language"\)\}/);
});

test("mobile header controls wrap in a two-column responsive grid without clipping long labels", () => {
  assert.match(css, /@media \(max-width: 680px\)[\s\S]*?\.topbar\s*\{[\s\S]*?position: relative !important;[\s\S]*?top: auto !important;/);
  assert.match(css, /\.top-actions\s*\{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.top-actions \.city-select,[\s\S]*?\.top-actions \.language-select\s*\{[\s\S]*?width: 100%;[\s\S]*?min-width: 0;/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /@media \(max-width: 380px\)[\s\S]*?\.top-actions\s*\{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test("mobile messages overlay covers sticky/header and bottom navigation layers", () => {
  assert.match(css, /\.messages-backdrop\s*\{[\s\S]*?z-index: 300 !important/);
  assert.match(css, /\.messages-window\s*\{[\s\S]*?height: 100dvh !important/);
  assert.match(css, /\.mobile-bottom-nav\s*\{\s*z-index: 80 !important/);
});

test("accessibility launcher is removed while the full-screen inbox is open", () => {
  assert.match(app, /\{!showMessages && <div className="gm-accessibility">/);
  assert.match(css, /\.gm-accessibility\s*\{[\s\S]*?display: grid !important;[\s\S]*?position: static !important;[\s\S]*?inset: auto !important;/);
});

test("Georgian and English header labels are available and controls remain named", () => {
  for (const language of ["EN", "KA"]) {
    for (const label of ["City", "Language", "Messages", "Notifications", "My profile", "My Ads", "Log in / Sign up"]) {
      assert.ok(translate(language, label), language + ": " + label);
    }
  }
  assert.notEqual(translate("KA", "Notifications"), "Notifications");
});
