import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LISTING_PROMOTIONS_ENABLED, SERVICE_PAYMENTS_ENABLED } from "../src/lib/feature-flags.js";

test("listing promotions and paid-service payments are excluded from the Batumi MVP", () => {
  assert.equal(LISTING_PROMOTIONS_ENABLED, false);
  assert.equal(SERVICE_PAYMENTS_ENABLED, false);
});

test("disabled promotion and payment features do not query or expose user/admin controls", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

  assert.match(app, /if \(!SERVICE_PAYMENTS_ENABLED\)/);
  assert.match(app, /if \(!LISTING_PROMOTIONS_ENABLED\)/);
  assert.match(app, /LISTING_PROMOTIONS_ENABLED && <SellerPromotions/);
  assert.match(app, /SERVICE_PAYMENTS_ENABLED && <section className="seller-payment-history/);

  assert.match(admin, /SERVICE_PAYMENTS_ENABLED\s*\?\s*supabase\.from\("marketplace_transactions"\)/);
  assert.match(admin, /SERVICE_PAYMENTS_ENABLED\s*\?\s*supabase\.from\("service_payment_orders"\)/);
  assert.match(admin, /SERVICE_PAYMENTS_ENABLED && <button[\s\S]*Service payments/);
  assert.match(admin, /LISTING_PROMOTIONS_ENABLED && <button[\s\S]*Promotions/);
  assert.match(admin, /SERVICE_PAYMENTS_ENABLED && tab === "payments"/);
  assert.match(admin, /LISTING_PROMOTIONS_ENABLED && tab === "promotions"/);
  assert.match(admin, /SERVICE_PAYMENTS_ENABLED && \(\s*<div className="admin-transaction-ledger">/);
});
