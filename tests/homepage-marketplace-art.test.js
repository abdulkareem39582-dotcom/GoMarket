import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("homepage uses the local marketplace illustration instead of a remote stock photo", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /src="\/marketplace-hero\.svg"/);
  assert.doesNotMatch(app, /images\.unsplash\.com\/photo-1441986300917/);
  assert.match(app, /language === "KA" \? "GoMarket-ის ბაზრის ილუსტრაცია/);
  assert.match(app, /language === "RU" \? "Иллюстрация маркетплейса GoMarket/);
});

test("marketplace hero asset is original, accessible and locally cached", async () => {
  const hero = await readFile(new URL("../public/marketplace-hero.svg", import.meta.url), "utf8");
  const sw = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(hero, /<title id="title">GoMarket finds across Georgia<\/title>/);
  assert.match(hero, /<desc id="desc">Original illustration/);
  assert.match(sw, /const CACHE_NAME = "gomarket-shell-v2"/);
  assert.match(sw, /"\/marketplace-hero\.svg"/);
});

test("homepage loads Manrope and Noto Sans Georgian with a high-priority hero preload", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /family=Manrope/);
  assert.match(html, /family=Noto\+Sans\+Georgian/);
  assert.match(html, /rel="preload" as="image" href="\/marketplace-hero\.svg" fetchpriority="high"/);
});
