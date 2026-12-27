import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller review UI describes the actual sold-listing eligibility, not a verified purchase", async () => {
  const profile = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");

  assert.doesNotMatch(profile, /Verified purchase|completed purchases|Select a completed purchase/);
  assert.match(profile, /Sold-listing review/);
  assert.match(profile, /\.eq\("seller_id", sellerId\)\.eq\("buyer_id", user\.id\)\.eq\("listings\.status", "sold"\)/);
  assert.match(profile, /You can review this seller after chatting about a listing that is marked as sold\./);
  assert.match(translations, /"Sold-listing review":"შეფასება გაყიდულ განცხადებაზე"/);
  assert.match(translations, /"Sold-listing review":"Отзыв о проданном объявлении"/);
  assert.doesNotMatch(translations, /Verified purchase|completed purchases|Select a completed purchase/);
});
