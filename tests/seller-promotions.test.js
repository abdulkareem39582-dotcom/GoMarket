import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("promotion requests are owner-bound and require an active owned listing", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261210030000_listing_promotions.sql", import.meta.url), "utf8");
  assert.match(sql, /seller_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /l\.user_id = \(select auth\.uid\(\)\) and l\.status = 'active'/);
  assert.match(sql, /status = 'pending'/);
  assert.match(sql, /one_open_per_listing/);
  assert.match(sql, /public\.admin_users/);
  assert.match(sql, /expires_at > now\(\)/);
});

test("seller promotion UI supports request and administrator approval", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /requestPromotion/);
  assert.match(component, /review\(row, "active"\)/);
  assert.match(component, /7 \* 86400000/);
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /featuredListingIds\.includes/);
  assert.match(app, /<SellerPromotions user=\{user\} listings=\{myAds\}/);
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(admin, /isAdmin \/>/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Promote your ad"));
    assert.ok(translate(language, "Approve for 7 days"));
    assert.ok(translate(language, "Request free feature"));
  }
});
