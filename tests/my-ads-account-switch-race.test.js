import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("account changes invalidate any in-flight My Ads request", () => {
  assert.match(source, /const myAdsLoadRequestRef = useRef\(0\)/);
  assert.match(source, /if \(authUserIdRef\.current !== nextUserId\) myAdsLoadRequestRef\.current \+= 1/);
});

test("My Ads checks its request generation before committing private data", () => {
  const start = source.indexOf("async function openMyAds()");
  const end = source.indexOf("function startEditingAd", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /requestId === myAdsLoadRequestRef\.current && authUserIdRef\.current === ownerId/);
  for (const setter of ["setMyAds(adsWithViews)", "setSellerStats({", "setSellerFollowers("]) {
    const commit = handler.indexOf(setter);
    assert.ok(commit > 0, setter);
    assert.ok(handler.lastIndexOf("if (!isCurrentRequest()) return;", commit) > 0, setter);
  }
  assert.match(handler, /if \(!isCurrentRequest\(\)\) return;[\s\S]*setShowMyAds\(true\)/);
});
