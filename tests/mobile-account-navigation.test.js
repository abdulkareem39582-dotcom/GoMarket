import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("mobile navigation exposes home, saved, sell, messages and account", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf('<nav className="mobile-bottom-nav"');
  const nav = app.slice(start, app.indexOf("</nav>", start));
  assert.equal((app.match(/className="mobile-bottom-nav"/g) || []).length, 1);
  assert.ok(["Home", "Saved", "Sell", "Messages", "Account"].every(label => nav.includes('ui("' + label + '")')));
  assert.match(nav, /aria-label=\{ui\("Main navigation"\)\}/);
  assert.match(nav, /aria-pressed=\{showMyAds\}/);
  assert.match(nav, /openMyAds\(\)/);
  assert.match(nav, /unreadMessages > 0/);
  assert.doesNotMatch(nav, /Categories/);
});

test("mobile navigation labels are available in English, Georgian and Russian", () => {
  for (const language of ["EN", "KA", "RU"]) {
    for (const label of ["Home", "Saved", "Sell", "Messages", "Account", "Main navigation"]) {
      assert.ok(translate(language, label), language + ": " + label);
    }
  }
});
