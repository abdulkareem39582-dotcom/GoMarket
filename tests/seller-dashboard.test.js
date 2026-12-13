import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("seller center loads aggregate follower count and listing view totals", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /get_seller_follower_count/);
  assert.match(app, /setSellerFollowers/);
  assert.match(app, /sellerStats\.views/);
  assert.match(app, /Listing performance/);
  assert.match(app, /viewCount/);
  assert.match(app, /slice\(0, 3\)/);
});

test("seller dashboard analytics labels are translated in all supported languages", () => {
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Followers"));
    assert.ok(translate(language, "Listing performance"));
    assert.ok(translate(language, "Your most viewed ads"));
    assert.ok(translate(language, "Top 3"));
  }
  assert.equal(translate("KA", "Followers"), "გამომწერები");
  assert.equal(translate("RU", "Followers"), "Подписчики");
  assert.equal(translate("KA", "Listing performance"), "განცხადებების შედეგები");
  assert.equal(translate("RU", "Listing performance"), "Статистика объявлений");
  assert.equal(translate("KA", "Your most viewed ads"), "თქვენი ყველაზე ნახვადი განცხადებები");
  assert.equal(translate("RU", "Your most viewed ads"), "Ваши самые просматриваемые объявления");
});
