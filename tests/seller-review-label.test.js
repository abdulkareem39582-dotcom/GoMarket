import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller review UI does not claim an independently verified purchase", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /Conversation-based review/);
  assert.doesNotMatch(source, /seller-review-verified">\{t\("Verified purchase"\)\}/);
  assert.match(source, /GoMarket does not independently verify payment, delivery or item condition/);
});

test("conversation-based review label is translated into Georgian and Russian", async () => {
  const source = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(source, /"Conversation-based review": "საუბარზე დაფუძნებული შეფასება"/);
  assert.match(source, /"Conversation-based review": "Отзыв на основе переписки"/);
});


test("seller review eligibility wording describes a sold-listing conversation, not a verified purchase", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /completed purchases|completed purchase/);
  assert.match(source, /Checking your review eligibility/);
  assert.match(source, /Select a sold-listing conversation/);
});
