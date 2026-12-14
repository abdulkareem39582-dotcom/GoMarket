import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CategoryFilterFields from "../src/CategoryFilterFields.js";
import {
  CATEGORY_FILTERS, matchesCategoryFilters, validateCategoryDetails,
  formatJobSalary, getVehicleDetailFields, getComparableListingPrice
} from "../src/lib/category-marketplace.js";
import { buildListingPayload } from "../src/lib/my-ads-utils.js";
import { matchesPriceFilters } from "../src/lib/market-filter-utils.js";
import { translate } from "../src/i18n.js";

test("Real Estate filters support type, offer, bedrooms, area bounds and district text", () => {
  const flat = { category: "Real Estate", details: { listingType: "For rent", propertyType: "Apartment", bedrooms: "4", areaSqm: "78", district: "Old Boulevard" } };
  assert.equal(matchesCategoryFilters(flat, { listingType: "For rent", propertyType: "Apartment", bedrooms: "4+", minArea: "70", maxArea: "90", district: "boulevard" }), true);
  assert.equal(matchesCategoryFilters(flat, { listingType: "For sale" }), false);
  assert.equal(matchesCategoryFilters(flat, { minArea: "80" }), false);
  assert.equal(matchesCategoryFilters({ category: "Real Estate", details: {} }, { minArea: "1" }), false);
  assert.equal(matchesCategoryFilters(flat, { bedrooms: "Studio" }), false);
});


test("Real Estate filters include bathrooms, furnishing and rental period", () => {
  const apartment = {
    category: "Real Estate",
    details: {
      listingType: "For rent", propertyType: "Apartment", bedrooms: "2",
      bathrooms: "2", areaSqm: "82", furnishing: "Furnished",
      rentalPeriod: "Monthly", district: "New Boulevard"
    }
  };
  assert.equal(matchesCategoryFilters(apartment, {
    bathrooms: "2", furnishing: "Furnished", rentalPeriod: "Monthly"
  }), true);
  assert.equal(matchesCategoryFilters(apartment, { bathrooms: "4+" }), false);
  assert.equal(matchesCategoryFilters({ ...apartment, details: { ...apartment.details, bathrooms: "4+" } }, { bathrooms: "4+" }), true);
  assert.equal(matchesCategoryFilters(apartment, { furnishing: "Unfurnished" }), false);
  assert.equal(matchesCategoryFilters(apartment, { rentalPeriod: "Daily" }), false);
  assert.equal(matchesCategoryFilters({ ...apartment, details: { ...apartment.details, listingType: "For sale" } }, {
    rentalPeriod: "Monthly"
  }), false);
});

test("Real Estate area filters reject negative values and contradictory ranges", () => {
  const property = { category: "Real Estate", details: { areaSqm: "75" } };
  assert.equal(matchesCategoryFilters(property, { minArea: "80", maxArea: "60" }), false);
  assert.equal(matchesCategoryFilters(property, { minArea: "-1" }), false);
  assert.equal(matchesCategoryFilters(property, { maxArea: "-1" }), false);
  assert.equal(matchesCategoryFilters(property, { minArea: "70", maxArea: "80" }), true);
});

test("Vehicle filters support partial make, type, year range, fuel, transmission, customs and steering", () => {
  const car = { category: "Vehicles", details: { vehicleType: "Car", make: "Toyota", model: "Prius", year: "2018", fuelType: "Hybrid", transmission: "Automatic", customsStatus: "Cleared", steeringWheel: "Left" } };
  assert.equal(matchesCategoryFilters(car, { vehicleType: "Car", make: "toy", minYear: "2015", maxYear: "2020", fuelType: "Hybrid", transmission: "Automatic", customsStatus: "Cleared", steeringWheel: "Left" }), true);
  assert.equal(matchesCategoryFilters(car, { minYear: "2019" }), false);
  assert.equal(matchesCategoryFilters(car, { fuelType: "Diesel" }), false);
  assert.equal(matchesCategoryFilters({ category: "Vehicles", details: { subcategory: "SUV" } }, { vehicleType: "SUV" }), true);
});

test("Job filters match overlapping salary ranges, currency, employment and work mode", () => {
  const job = { category: "Jobs", currency: "GEL", details: { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", workSchedule: "Flexible", salaryPeriod: "Monthly", salaryMin: "1800", salaryMax: "2600", salaryCurrency: "GEL" } };
  assert.equal(matchesCategoryFilters(job, { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", workSchedule: "Flexible", salaryPeriod: "Monthly", minSalary: "2000", maxSalary: "3000" }), true);
  assert.equal(matchesCategoryFilters(job, { salaryPeriod: "Yearly" }), false);
  assert.equal(matchesCategoryFilters(job, { workSchedule: "Night shift" }), false);
  assert.equal(matchesCategoryFilters(job, { minSalary: "-1" }), false);
  assert.equal(matchesCategoryFilters(job, { maxSalary: "-1" }), false);
  assert.equal(matchesCategoryFilters(job, { minSalary: "2700" }), false);
  assert.equal(matchesCategoryFilters(job, { maxSalary: "1500" }), false);
  assert.equal(matchesCategoryFilters({ category: "Jobs", details: { salaryMin: "1800" } }, { minSalary: "2000" }), true);
  assert.equal(matchesCategoryFilters({ category: "Jobs", details: { salaryMax: "2500" } }, { maxSalary: "2000" }), true);
  assert.equal(matchesCategoryFilters(job, { salaryCurrency: "USD" }), false);
  assert.equal(matchesCategoryFilters(job, { maxSalary: "1000", minSalary: "2000" }), false);
});

test("Category-specific listing validation rejects invalid vehicle, property and job details", () => {
  assert.equal(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "2018", mileage: "90000" }, 2026), null);
  assert.match(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "1800" }, 2026), /valid vehicle year/i);
  assert.match(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "2018", mileage: "-1" }, 2026), /Mileage cannot be negative/i);
  assert.match(validateCategoryDetails("Real Estate", { listingType: "For sale", propertyType: "Apartment", areaSqm: "0" }), /greater than zero/i);
  assert.match(validateCategoryDetails("Real Estate", { listingType: "For sale", propertyType: "Apartment", floor: "5", totalFloors: "3" }), /Floor cannot exceed/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "yes", salaryMin: "2000", salaryMax: "1000" }), /at least the minimum/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "" }), /authorized to publish/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "yes", salaryPeriod: "Never" }), /valid salary period/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "yes", workSchedule: "Never" }), /valid work schedule/i);
});

test("Job salaries format in the selected currency and support open-ended ranges", () => {
  assert.equal(formatJobSalary({ salaryCurrency: "USD", salaryMin: "1500", salaryMax: "" }), "From $1,500 / Monthly");
  assert.equal(formatJobSalary({ salaryCurrency: "GEL", salaryMax: "2500", salaryPeriod: "Weekly" }), "Up to ₾2,500 / Weekly");
  assert.equal(formatJobSalary({}), "Salary negotiable");
  assert.equal(getComparableListingPrice({ category: "Jobs", details: { salaryMax: "2500" } }), 2500);
  assert.equal(getComparableListingPrice({ price: "99" }), 99);
});

test("Job payload stores salary currency and uses maximum salary when no minimum is supplied", () => {
  const payload = buildListingPayload(
    { title: "Remote developer", category: "Jobs", city: "Tbilisi", condition: "New", description: "" },
    { companyName: "Example", employerConfirmed: "yes", salaryCurrency: "USD", salaryMin: "", salaryMax: "2500" },
    [], []
  );
  assert.equal(payload.currency, "USD");
  assert.equal(payload.price, 2500);
  assert.equal(payload.details.salaryCurrency, "USD");
});

test("Specialized filters render the expected controls and do not affect other categories", () => {
  for (const category of ["Real Estate", "Vehicles", "Jobs"]) {
    const html = renderToStaticMarkup(React.createElement(CategoryFilterFields, { category, filters: {}, onChange() {}, ui: (value) => value }));
    assert.match(html, /category-filter-row/);
    for (const field of CATEGORY_FILTERS[category]) assert.ok(html.includes(field.name), category + " missing " + field.name);
  }
  assert.equal(renderToStaticMarkup(React.createElement(CategoryFilterFields, { category: "Electronics", filters: {}, onChange() {} })), "");
  assert.equal(matchesCategoryFilters({ category: "Electronics", details: {} }, { propertyType: "House" }, "Electronics"), true);
});

test("Vehicle details include Georgia customs and steering fields only when populated", () => {
  assert.deepEqual(getVehicleDetailFields({ customsStatus: "Cleared", steeringWheel: "Right" }), [["customsStatus", "Customs status"], ["steeringWheel", "Steering wheel"]]);
  assert.deepEqual(getVehicleDetailFields({}), []);
});

test("Price filters compare job compensation using the salary range and currency", () => {
  const job = { category: "Jobs", price: 0, currency: "USD", details: { salaryMin: "", salaryMax: "2500" } };
  assert.equal(matchesPriceFilters(job, { currency: "USD", minPrice: "2000" }), true);
  assert.equal(matchesPriceFilters(job, { currency: "USD", maxPrice: "2500" }), true);
  assert.equal(matchesPriceFilters(job, { currency: "GEL" }), false);
});

test("Category labels and validation messages are translated in English, Georgian and Russian", () => {
  const keys = ["More filters", "Vehicle type", "Steering wheel", "Salary currency", "Minimum salary", "Maximum salary", "Customs status", "Maximum salary must be at least the minimum salary.", "Bathrooms", "Furnishing", "Rental period", "Furnished", "Unfurnished", "Partly furnished", "Daily", "Monthly", "Yearly"];
  const georgian = ["დამატებითი ფილტრები", "სატრანსპორტო საშუალების ტიპი", "საჭის მდებარეობა", "ხელფასის ვალუტა", "მინიმალური ხელფასი", "მაქსიმალური ხელფასი", "საბაჟო სტატუსი", "მაქსიმალური ხელფასი მინიმალურზე ნაკლები ვერ იქნება.", "სააბაზანოები", "ავეჯი", "ქირავნობის პერიოდი", "ავეჯით", "ავეჯის გარეშე", "ნაწილობრივ ავეჯით", "დღიური", "თვიური", "წლიური"];
  const russian = ["Дополнительные фильтры", "Тип транспорта", "Расположение руля", "Валюта зарплаты", "Минимальная зарплата", "Максимальная зарплата", "Таможенный статус", "Максимальная зарплата должна быть не меньше минимальной.", "Ванные комнаты", "Меблировка", "Период аренды", "С мебелью", "Без мебели", "Частично меблирована", "Ежедневная", "Ежемесячная", "Ежегодная"];
  keys.forEach((key, index) => {
    assert.equal(translate("EN", key), key);
    assert.equal(translate("KA", key), georgian[index]);
    assert.equal(translate("RU", key), russian[index]);
  });
});


test("server-side category search bounds numeric casts against malformed oversized JSON values", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261214173025_search_category_jobs_and_bathrooms.sql", import.meta.url), "utf8");
  assert.ok((migration.match(/\^\[0-9\]\{1,12\}/g) || []).length >= 10, "numeric casts should have bounded digit lengths");
  assert.ok((migration.match(/\^\[0-9\]\{1,4\}\$/g) || []).length >= 4, "integer casts should have bounded digit lengths");
  assert.doesNotMatch(migration, /\^\[0-9\]\+\(\[\.\]\[0-9\]\+\)\?\$/);
  assert.doesNotMatch(migration, /\^\[0-9\]\+\$/);
  assert.match(migration, /nullif\(pg_catalog\.btrim\(l\.details->>'salaryCurrency'\),''\)/);
  assert.match(migration, /nullif\(pg_catalog\.btrim\(l\.details->>'vehicleType'\),''\)/);
  assert.match(migration, /pg_catalog\.strpos\(pg_catalog\.lower\(coalesce\(l\.details->>'make',''\)\)/);
  assert.match(migration, /pg_catalog\.strpos\(pg_catalog\.lower\(coalesce\(l\.details->>'district',''\)\)/);
});


test("Jobs salary sorting is enabled only for an explicit salary currency", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.equal((app.match(/detailFilters\.salaryCurrency !== "All"/g) || []).length, 2);
});

test("Jobs listing description is required in the posting form", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /<textarea name="description"[^>]*required=\{form\.category === "Jobs"\}/);
});
