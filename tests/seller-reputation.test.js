import test from "node:test";
import assert from "node:assert/strict";
import { formatSellerTenure } from "../src/lib/seller-reputation-utils.js";

const NOW = Date.parse("2026-12-10T00:00:00Z");

test("seller tenure is localized and rejects invalid or future dates", () => {
  assert.equal(formatSellerTenure("2026-11-20T00:00:00Z", "EN", NOW), "New account");
  assert.equal(formatSellerTenure("2026-09-10T00:00:00Z", "EN", NOW), "3 months");
  assert.equal(formatSellerTenure("2024-12-10T00:00:00Z", "EN", NOW), "2 years");
  assert.equal(formatSellerTenure("2026-09-10T00:00:00Z", "KA", NOW), "3 თვე");
  assert.equal(formatSellerTenure("2024-12-10T00:00:00Z", "RU", NOW), "2 года");
  assert.equal(formatSellerTenure("not-a-date", "EN", NOW), "");
  assert.equal(formatSellerTenure("2027-01-01T00:00:00Z", "EN", NOW), "");
  assert.equal(formatSellerTenure(null, "EN", NOW), "");
});

test("listing trust summary exposes MVP-safe signals without identity verification", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(app, /identity_verified|identityVerified|Identity verified/);
  assert.match(app, /email_verified/);
  assert.match(app, /Email verified/);
  assert.match(app, /formatSellerTenure/);
  assert.match(app, /reviewCount > 0/);\n  assert.match(app, /sellerTrust: "Seller reputation"/);\n  assert.doesNotMatch(app, /Look for verification badges on seller profiles/);
});
