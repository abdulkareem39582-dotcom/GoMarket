import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("My Ads loads every seller listing in bounded pages", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function openMyAds()");
  const end = app.indexOf("function startEditingAd(item)", start);
  assert.ok(start >= 0 && end > start);
  const source = app.slice(start, end);
  assert.match(source, /const pageSize = 500/);
  assert.match(source, /const ownerId = user\.id[\s\S]*?from\("listings"\)[\s\S]*?\.eq\("user_id", ownerId\)[\s\S]*?\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(source, /ownAds\.push\(\.\.\.page\)/);
  assert.match(source, /if \(page\.length < pageSize\) break/);
});

test("My Ads view analytics paginate every seller listing's views", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function openMyAds()");
  const end = app.indexOf("function startEditingAd(item)", start);
  const source = app.slice(start, end);
  assert.match(source, /idOffset \+= 100/);
  assert.match(source, /\.in\("listing_id", listingIds\)[\s\S]*?\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(source, /viewCounts\.set\(row\.listing_id, \(viewCounts\.get\(row\.listing_id\) \|\| 0\) \+ 1\)/);
  assert.match(source, /views: adsWithViews\.reduce/);
});

test("My Ads queries are scoped to the signed-in seller", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function openMyAds()");
  const end = app.indexOf("function startEditingAd(item)", start);
  const source = app.slice(start, end);
  assert.match(source, /const ownerId = user\.id/);
  assert.match(source, /\.eq\("user_id", ownerId\)/);
  assert.match(source, /\.eq\("seller_id", ownerId\)/);
});

test("My Ads and seller profile pagination use stable timestamp-plus-ID ordering", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const seller = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const myAdsStart = app.indexOf("async function openMyAds()");
  const myAdsEnd = app.indexOf("function startEditingAd(item)", myAdsStart);
  const myAds = app.slice(myAdsStart, myAdsEnd);
  assert.match(myAds, /\.order\("created_at", \{ ascending: false \}\)\s*\.order\("id", \{ ascending: false \}\)\s*\.range\(offset, offset \+ pageSize - 1\)/);
  for (const name of ["async function loadSellerListings()", "async function loadReviews()"]) {
    const start = seller.indexOf(name);
    const end = seller.indexOf("\n  async function ", start + 10);
    const block = seller.slice(start, end < 0 ? seller.length : end);
    assert.match(block, /\.order\("created_at", \{ ascending: false \}\)\s*\.order\("id", \{ ascending: false \}\)\s*\.range\(offset, offset \+ pageSize - 1\)/);
  }
});
