import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatListingPrice } from "../src/lib/my-ads-utils.js";
import { formatJobSalary } from "../src/lib/category-marketplace.js";

const localeFor = language => language === "KA" ? "ka-GE" : language === "RU" ? "ru-GE" : "en-US";

test("listing prices use the selected English, Georgian or Russian number locale", () => {
  for (const language of ["EN", "KA", "RU"]) {
    const locale = localeFor(language);
    const expected = new Intl.NumberFormat(locale, {
      style: "currency", currency: "GEL", currencyDisplay: "narrowSymbol", maximumFractionDigits: 2
    }).format(1234.5);
    assert.equal(formatListingPrice(1234.5, "GEL", language), expected);
  }
});

test("job salary ranges use the selected locale and listing currency", () => {
  for (const [language, currency] of [["EN", "USD"], ["KA", "GEL"], ["RU", "USD"]]) {
    const locale = localeFor(language);
    const details = { salaryMin: "1234.5", salaryMax: "2500", salaryCurrency: currency, salaryPeriod: "Monthly" };
    const expectedMin = new Intl.NumberFormat(locale, {
      style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2
    }).format(1234.5);
    const output = formatJobSalary(details, value => value, language);
    assert.ok(output.includes(expectedMin), language + " salary locale");
    assert.ok(output.includes("Monthly"));
  }
});

test("the app and My Ads pass the selected language into all price formatters", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const row = await readFile(new URL("../src/MyAdRow.js", import.meta.url), "utf8");
  assert.ok(app.includes("formatListingPrice(item.price, item.currency, language)"));
  assert.ok(app.includes("formatListingPrice(selectedListing.price, selectedListing.currency, language)"));
  assert.ok(app.includes("formatJobSalary(item.details, ui, language)"));
  assert.ok(app.includes("formatJobSalary(selectedListing.details, ui, language)"));
  assert.ok(row.includes("formatListingPrice(item.price, item.currency, language)"));
  assert.ok(row.includes("formatJobSalary(item.details, ui, language)"));
  assert.ok(row.includes('language === "RU" ? "ru-GE"'));
});
