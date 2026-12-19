import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("homepage hero uses original local marketplace artwork instead of stock imagery", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const hero = await readFile(new URL("../public/marketplace-hero.svg", import.meta.url), "utf8");
  assert.ok(app.includes('src="/marketplace-hero.svg"'));
  assert.ok(hero.includes("GoMarket finds across Georgia"));
  assert.ok(!app.includes("images.unsplash.com/photo-1441986300917-64674bd600d8"));
});

test("listing cards lazily load photos and reveal a category fallback when a photo fails", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
  assert.match(app, /className="listing-photo"[^>]*loading="lazy"[^>]*decoding="async"[^>]*onError=/);
  assert.ok(app.includes('className="listing-placeholder" hidden'));
  assert.ok(app.includes("event.currentTarget.nextElementSibling.hidden = false"));
  assert.ok(css.includes(".app-shell .listing-placeholder"));
  assert.ok(css.includes(".listing-placeholder[hidden]"));
});

test("listing details show a fallback for broken images and close a broken full-screen viewer", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
  assert.ok(app.includes('className="detail-photo-fallback" hidden'));
  assert.ok(app.includes("onError={() => setShowPhotoViewer(false)}"));
  assert.ok(css.includes(".detail-photo-fallback"));
});

test("homepage layout remains responsive and respects reduced-motion preferences", async () => {
  const main = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/redesign.css", import.meta.url), "utf8");
  assert.ok(main.includes('import "./redesign.css"'));
  assert.ok(css.includes(".app-shell .empty-state"));
  assert.ok(css.includes("@media (max-width: 1100px)"));
  assert.ok(css.includes("@media (max-width: 680px)"));
  assert.ok(css.includes("@media (max-width: 380px)"));
  assert.ok(css.includes("prefers-reduced-motion: reduce"));
});
