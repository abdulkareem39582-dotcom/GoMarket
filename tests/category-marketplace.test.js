import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CategoryFilterFields from "../src/CategoryFilterFields.js";
import {
  CATEGORY_FILTERS,
  matchesCategoryFilters,
  validateCategoryDetails,
  formatJobSalary,
  getVehicleDetailFields
} from "../src/lib/category-marketplace.js";
import { buildListingPayload } from "../src/lib/my-ads-utils.js";
import { translate } from "../src/i18n.js";

test("Real Estate filters match offer, property type, bedrooms, area and district", () => {
  const apartment = {
    category: "Real Estate",
    details: { listingType: "For rent", propertyType: "Apartment", bedrooms: "2", areaSqm: "78", district: "Old Boulevard" }
  };
  assert.equal(matchesCategoryFilters(apartment, {
    listingType: "For rent", propertyType: "Apartment", bedrooms: "2", minArea: "70", maxArea: "90", district: "boulevard"
  }), true);
  assert.equal(matchesCategoryFilters(apartment, { listingType: "For sale" }), false);
  assert.equal(matchesCategoryFilters(apartment, { minArea: "80" }), false);
  assert.equal(matchesCategoryFilters(apartment, { bedrooms: "4+" }), false);
});

test("Vehicles filters match type, make, year range, fuel and transmission", () => {
  const car = {
    category: "Vehicles",
    details: { vehicleType: "Car", make: "Toyota", model: "Prius", year: "2018", fuelType: "Hybrid", transmission: "Automatic" }
  };
  assert.equal(matchesCategoryFilters(car, {
    vehicleType: "Car", make: "toy", minYear: "2015", maxYear: "2020", fuelType: "Hybrid", transmission: "Automatic"
  }), true);
  assert.equal(matchesCategoryFilters(car, { minYear: "2019" }), false);
  assert.equal(matchesCategoryFilters(car, { fuelType: "Diesel" }), false);
  assert.equal(matchesCategoryFilters({ category: "Vehicles", details: { subcategory: "SUV" } }, { vehicleType: "SUV" }), true);
});

test("Jobs filters match employment, work mode, experience and overlapping salary ranges", () => {
  const job = {
    category: "Jobs",
    details: { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", salaryMin: "1800", salaryMax: "2600" }
  };
  assert.equal(matchesCategoryFilters(job, {
    employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", minSalary: "2000", maxSalary: "3000"
  }), true);
  assert.equal(matchesCategoryFilters(job, { minSalary: "2700" }), false);
  assert.equal(matchesCategoryFilters(job, { maxSalary: "1500" }), false);
  assert.equal(matchesCategoryFilters(job, { workMode: "On-site" }), false);
});

test("Category-specific listing forms validate core fields and numeric ranges", () => {
  assert.equal(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "2018", mileage: "90000" }, 2026), null);
  assert.match(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "1800" }, 2026), /valid vehicle year/i);
  assert.match(validateCategoryDetails("Vehicles", { make: "Toyota", model: "Prius", year: "2018", mileage: "-1" }, 2026), /Mileage cannot be negative/i);

  assert.equal(validateCategoryDetails("Real Estate", { listingType: "For sale", propertyType: "Apartment", areaSqm: "65" }), null);
  assert.match(validateCategoryDetails("Real Estate", { listingType: "For sale", propertyType: "Apartment", areaSqm: "0" }), /greater than zero/i);

  assert.equal(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "yes", salaryMin: "1000", salaryMax: "2000" }), null);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "yes", salaryMin: "2000", salaryMax: "1000" }), /at least the minimum/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "" }), /authorized to publish/i);
});

test("Each specialized filter panel renders its actual controls", () => {
  for (const category of ["Real Estate", "Vehicles", "Jobs"]) {
    const html = renderToStaticMarkup(React.createElement(CategoryFilterFields, {
      category,
      filters: {},
      onChange() {},
      ui: (value) => value
    }));
    assert.match(html, /category-filter-row/);
    for (const field of CATEGORY_FILTERS[category]) {
      assert.ok(html.includes(field.name), category + " is missing " + field.name);
    }
  }
  assert.equal(renderToStaticMarkup(React.createElement(CategoryFilterFields, {
    category: "Electronics", filters: {}, onChange() {}, ui: (value) => value
  })), "");
});

test("Georgia vehicle details round-trip into filters: customs clearance and steering wheel", () => {
  const payload = buildListingPayload(
    { title: "Toyota Prius", category: "Vehicles", price: "9000", currency: "USD", city: "Batumi", condition: "Used", description: "" },
    { vehicleType: "Car", make: "Toyota", model: "Prius", year: "2018", fuelType: "Hybrid", transmission: "Automatic", customsStatus: "Cleared", steeringWheel: "Left" },
    [], []
  );
  assert.equal(payload.details.customsStatus, "Cleared");
  assert.equal(payload.details.steeringWheel, "Left");
  assert.equal(matchesCategoryFilters(payload, { customsStatus: "Cleared", steeringWheel: "Left" }, "Vehicles"), true);
  assert.equal(matchesCategoryFilters(payload, { customsStatus: "Not cleared" }, "Vehicles"), false);
  assert.equal(matchesCategoryFilters(payload, { steeringWheel: "Right" }, "Vehicles"), false);
});

test("Real Estate form serialization preserves Studio, square metres, district and city", () => {
  const payload = buildListingPayload(
    { title: "Studio near boulevard", category: "Real Estate", price: "500", currency: "GEL", city: "Batumi", condition: "Used", description: "" },
    { listingType: "For rent", propertyType: "Apartment", bedrooms: "Studio", areaSqm: "32", district: "Old Boulevard" },
    [], []
  );
  assert.equal(payload.city, "Batumi");
  assert.equal(payload.details.bedrooms, "Studio");
  assert.equal(payload.details.areaSqm, "32");
  assert.equal(matchesCategoryFilters(payload, { bedrooms: "Studio", minArea: "30", maxArea: "35", district: "boulevard" }, "Real Estate"), true);
});

test("Jobs form serialization preserves GEL/USD and supports min-only or negotiable salary", () => {
  const usd = buildListingPayload(
    { title: "Remote developer", category: "Jobs", city: "Tbilisi", condition: "New", description: "" },
    { companyName: "Example", employerConfirmed: "yes", salaryCurrency: "USD", salaryMin: "1500", salaryMax: "", salaryPeriod: "Monthly" },
    [], []
  );
  assert.equal(usd.currency, "USD");
  assert.equal(usd.details.salaryCurrency, "USD");
  assert.equal(matchesCategoryFilters(usd, { salaryCurrency: "USD", minSalary: "1400" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(usd, { salaryCurrency: "GEL" }, "Jobs"), false);
  assert.match(formatJobSalary(usd.details), /From \$1,500/);
  assert.equal(formatJobSalary({ salaryCurrency: "GEL" }), "Salary negotiable");
});

test("Georgia market labels are translated in English, Georgian and Russian", () => {
  const expected = {
    EN: ["Customs status", "Steering wheel", "Cleared", "Not cleared", "Left", "Right", "Salary currency", "From", "Up to"],
    KA: ["საბაჟო სტატუსი", "საჭის მდებარეობა", "განბაჟებული", "განუბაჟებელი", "მარცხენა", "მარჯვენა", "ხელფასის ვალუტა", "დან", "მდე"],
    RU: ["Таможенный статус", "Расположение руля", "Растаможен", "Не растаможен", "Левый", "Правый", "Валюта зарплаты", "От", "До"]
  };
  for (const language of ["EN", "KA", "RU"]) {
    const keys = ["Customs status", "Steering wheel", "Cleared", "Not cleared", "Left", "Right", "Salary currency", "From", "Up to"];
    keys.forEach((key, index) => assert.equal(translate(language, key), expected[language][index]));
  }
});


test("Vehicle detail specs show customs status and steering wheel, while older listings omit missing values", () => {
  assert.deepEqual(getVehicleDetailFields({ customsStatus: "Cleared", steeringWheel: "Right" }), [
    ["customsStatus", "Customs status"],
    ["steeringWheel", "Steering wheel"]
  ]);
  assert.deepEqual(getVehicleDetailFields({ customsStatus: "In transit" }), [
    ["customsStatus", "Customs status"]
  ]);
  assert.deepEqual(getVehicleDetailFields({}), []);
});

test("Every customs status round-trips through listing details and filters in EN, KA and RU", () => {
  const statuses = ["Cleared", "Not cleared", "In transit"];
  const translations = {
    EN: ["Cleared", "Not cleared", "In transit"],
    KA: ["განბაჟებული", "განუბაჟებელი", "ტრანზიტში"],
    RU: ["Растаможен", "Не растаможен", "В пути"]
  };
  for (const status of statuses) {
    const payload = buildListingPayload(
      { title: "Vehicle", category: "Vehicles", price: "8000", currency: "USD", city: "Batumi", condition: "Used", description: "" },
      { make: "Toyota", model: "Prius", year: "2018", customsStatus: status, steeringWheel: "Left" },
      [], []
    );
    assert.equal(payload.details.customsStatus, status);
    assert.equal(matchesCategoryFilters(payload, { customsStatus: status }, "Vehicles"), true);
    assert.equal(matchesCategoryFilters(payload, { customsStatus: statuses.find(value => value !== status) }, "Vehicles"), false);
  }
  for (const language of ["EN", "KA", "RU"]) {
    statuses.forEach((status, index) => assert.equal(translate(language, status), translations[language][index]));
    assert.equal(translate(language, "Steering wheel"), language === "EN" ? "Steering wheel" : language === "KA" ? "საჭის მდებარეობა" : "Расположение руля");
    assert.equal(translate(language, "Left"), language === "EN" ? "Left" : language === "KA" ? "მარცხენა" : "Левый");
    assert.equal(translate(language, "Right"), language === "EN" ? "Right" : language === "KA" ? "მარჯვენა" : "Правый");
  }
});

test("Jobs salary filtering covers equal, minimum-only, maximum-only, negotiable and currency boundaries", () => {
  const makeJob = (details) => buildListingPayload(
    { title: "Role", category: "Jobs", city: "Tbilisi", condition: "New", description: "" },
    { companyName: "Example", employerConfirmed: "yes", ...details },
    [], []
  );
  const equal = makeJob({ salaryCurrency: "GEL", salaryMin: "1500", salaryMax: "1500" });
  assert.equal(matchesCategoryFilters(equal, { salaryCurrency: "GEL", minSalary: "1500", maxSalary: "1500" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(equal, { minSalary: "1501" }, "Jobs"), false);
  assert.equal(matchesCategoryFilters(equal, { maxSalary: "1499" }, "Jobs"), false);

  const minimumOnly = makeJob({ salaryCurrency: "USD", salaryMin: "1200", salaryMax: "" });
  assert.equal(matchesCategoryFilters(minimumOnly, { salaryCurrency: "USD", minSalary: "1200" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(minimumOnly, { salaryCurrency: "USD", maxSalary: "1200" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(minimumOnly, { salaryCurrency: "GEL" }, "Jobs"), false);
  assert.equal(matchesCategoryFilters(minimumOnly, { salaryCurrency: "USD", maxSalary: "1199" }, "Jobs"), false);

  const maximumOnly = makeJob({ salaryCurrency: "GEL", salaryMin: "", salaryMax: "2000" });
  assert.equal(matchesCategoryFilters(maximumOnly, { salaryCurrency: "GEL", minSalary: "2000" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(maximumOnly, { salaryCurrency: "GEL", minSalary: "2001" }, "Jobs"), false);
  assert.equal(matchesCategoryFilters(maximumOnly, { salaryCurrency: "GEL", maxSalary: "2000" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(maximumOnly, { salaryCurrency: "GEL", maxSalary: "1999" }, "Jobs"), false);

  const negotiable = makeJob({ salaryCurrency: "USD", salaryPeriod: "Negotiable", salaryMin: "", salaryMax: "" });
  assert.equal(matchesCategoryFilters(negotiable, { salaryCurrency: "USD" }, "Jobs"), true);
  assert.equal(matchesCategoryFilters(negotiable, { salaryCurrency: "USD", minSalary: "1" }, "Jobs"), false);
  assert.equal(matchesCategoryFilters(negotiable, { salaryCurrency: "GEL" }, "Jobs"), false);
});

test("Shared price filters and sorting use job salary bounds, including maximum-only salaries", async () => {
  const { getComparableListingPrice } = await import("../src/lib/category-marketplace.js");
  assert.equal(getComparableListingPrice({ category: "Jobs", details: { salaryMin: "1800", salaryMax: "2600" }, price: 1800 }), 1800);
  assert.equal(getComparableListingPrice({ category: "Jobs", details: { salaryMin: "", salaryMax: "2400" }, price: 0 }), 2400);
  assert.equal(getComparableListingPrice({ category: "Jobs", details: { salaryMin: "", salaryMax: "" }, price: 0 }), 0);
  assert.equal(getComparableListingPrice({ category: "Vehicles", price: "9000" }), 9000);
});
