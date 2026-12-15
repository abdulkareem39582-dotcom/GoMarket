import test from "node:test";
import assert from "node:assert/strict";
import { formatCurrency, formatDate, formatNumber, localeForLanguage } from "../src/lib/locale-format.js";
import { formatListingPrice } from "../src/lib/my-ads-utils.js";
import { formatJobSalary } from "../src/lib/category-marketplace.js";
import { translate } from "../src/i18n.js";

test("locale selection is stable for English, Georgian and Russian", () => {
  assert.equal(localeForLanguage("EN"), "en-GB");
  assert.equal(localeForLanguage("KA"), "ka-GE");
  assert.equal(localeForLanguage("RU"), "ru-RU");
});

test("currency and number formatting follows the selected language", () => {
  assert.equal(formatCurrency(1234.5, "USD", "EN"), "$1,234.50");
  assert.equal(formatCurrency(1234.5, "USD", "KA"), "$1,234.50");
  assert.equal(formatCurrency(1234.5, "USD", "RU"), "1 234,50 $");
  assert.equal(formatListingPrice(1234.5, "GEL", "RU"), "1 234,50 ლ");
  assert.equal(formatNumber(1234567.89, "EN"), "1,234,567.89");
  assert.equal(formatNumber(1234567.89, "RU"), "1 234 567,89");
});

test("job salary ranges use the selected currency and locale", () => {
  const details = { salaryCurrency: "USD", salaryMin: "1500", salaryMax: "2500", salaryPeriod: "Monthly" };
  const ru = formatJobSalary(details, (value) => translate("RU", value), "RU");
  assert.match(ru, /1 500 \$–2 500 \$/);
  assert.ok(ru.includes(translate("RU", "Monthly")));
  const ka = formatJobSalary({ salaryCurrency: "GEL", salaryMin: "1000" }, (value) => translate("KA", value), "KA");
  assert.match(ka, /₾1,000/);
});

test("date formatting uses the selected locale", () => {
  assert.equal(formatDate("2026-12-15T12:00:00.000Z", "EN"), "15/12/2026");
  assert.equal(formatDate("2026-12-15T12:00:00.000Z", "RU"), "15.12.2026");
});

test("language preference is restored and persisted across reloads", async () => {
  const app = await (await import("node:fs/promises")).readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /localStorage\.getItem\("gomarket-language"\)/);
  assert.match(app, /localStorage\.setItem\("gomarket-language", language\)/);
  assert.match(app, /document\.documentElement\.lang = language === "KA" \? "ka" : language === "RU" \? "ru" : "en"/);
});
