import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("mobile app navigation exposes home, saved, sell, messages and account actions once", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.equal((app.match(/className="mobile-bottom-nav"/g) || []).length, 1);
  for (const label of ["Home", "Saved", "Sell", "Messages", "Account"]) {
    assert.match(app, new RegExp(`ui\\("${label}"\\)`));
  }
  assert.match(app, /setShowFavorites\(true\)/);
  assert.match(app, /if \(!user\) \{ setShowAuth\(true\); return; \} setShowMessages\(false\); setShowMyAds\(false\); setShowFavorites\(true\)/);
  assert.match(app, /openPostForm\(\)/);
  assert.match(app, /setShowMessages\(true\)/);
  assert.match(app, /openMyAds\(\)/);
  assert.match(app, /unreadMessages > 0/);
});

test("mobile navigation labels are translated into English, Georgian and Russian", () => {
  for (const language of ["EN", "KA", "RU"]) {
    for (const label of ["Home", "Saved", "Sell", "Messages", "Account", "Main navigation"]) {
      assert.ok(translate(language, label), `${language}: ${label}`);
    }
  }
});

test("mobile app layout respects safe areas and keeps dialogs above the navigation bar", async () => {
  const css = await readFile(new URL("../src/mobile-app.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /mobile-bottom-nav\s*\{\s*z-index:\s*15/);
  assert.match(css, /floating-messages-launcher\s*\{\s*display:\s*none/);
  assert.match(html, /viewport-fit=cover/);
});
