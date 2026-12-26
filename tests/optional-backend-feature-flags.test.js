import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { featureFlags } from "../src/lib/feature-flags.js";

test("unmigrated optional backend integrations are disabled by default", () => {
  assert.equal(featureFlags.userActivityTracking, false);
  assert.equal(featureFlags.marketplaceTransactions, false);
  assert.equal(featureFlags.servicePaymentOrders, false);
});

test("activity and payment requests are gated behind explicit feature flags", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");

  assert.match(app, /!featureFlags\.userActivityTracking/);
  assert.match(admin, /featureFlags\.userActivityTracking\s*\?/);
  assert.match(admin, /featureFlags\.marketplaceTransactions\s*\?/);
  assert.match(admin, /featureFlags\.servicePaymentOrders\s*\?/);
});
