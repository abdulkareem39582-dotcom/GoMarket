import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SELLER_IDENTITY_VERIFICATION_ENABLED } from "../src/lib/feature-flags.js";

test("seller identity verification UI is disabled for the Batumi MVP", () => {
  assert.equal(SELLER_IDENTITY_VERIFICATION_ENABLED, false);
});

test("disabled identity verification does not query, subscribe, or expose review controls", async () => {
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  const seller = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(admin, /SELLER_IDENTITY_VERIFICATION_ENABLED\s*\?\s*supabase\.from\("seller_verification_requests"\)/);
  assert.match(admin, /if \(SELLER_IDENTITY_VERIFICATION_ENABLED\) \{[\s\S]*seller_verification_requests/);
  assert.match(admin, /SELLER_IDENTITY_VERIFICATION_ENABLED && <button[\s\S]*Identity checks/);
  assert.match(admin, /SELLER_IDENTITY_VERIFICATION_ENABLED && tab === "verification"/);

  assert.match(seller, /if \(SELLER_IDENTITY_VERIFICATION_ENABLED\) void loadVerificationRequest\(\)/);
  assert.match(seller, /SELLER_IDENTITY_VERIFICATION_ENABLED && <section className="phone-verification-panel seller-identity-verification">/);
  assert.doesNotMatch(seller, /identity_verified|Identity verified/);
  assert.doesNotMatch(app, /identity_verified|identityVerified|Identity verified/);
});
