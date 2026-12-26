import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("seller reviews are labelled as conversation-linked, not verified purchases", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /Conversation-linked review/);
  assert.doesNotMatch(source, /Verified purchase/);
  assert.match(source, /GoMarket does not independently verify payment, delivery or item condition/);
});

test("review eligibility copy accurately describes conversations", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /Checking your eligible conversations/);
  assert.match(source, /Select an eligible conversation/);
  assert.match(source, /eligible conversations with this seller/);
});

test("conversation-linked review wording is translated in Georgian and Russian", () => {
  for (const key of [
    "Conversation-linked review",
    "Checking your eligible conversations…",
    "Select an eligible conversation",
    "You've reviewed all eligible conversations with this seller.",
    "We couldn't check your eligible conversations. Please refresh and try again."
  ]) {
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});

test("public seller profile selects verification flags but not private email or phone values", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /display_name,avatar_url,bio,location,phone_verified,email_verified,identity_verified,created_at/);
  assert.doesNotMatch(source, /select\("[^\"]*email[^\"]*phone[^\"]*"\)/);
});
