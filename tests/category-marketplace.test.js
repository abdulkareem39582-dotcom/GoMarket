import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CategoryFilterFields from "../src/CategoryFilterFields.js";
import {
  CATEGORY_FILTERS,
  matchesCategoryFilters,
  validateCategoryDetails
} from "../src/lib/category-marketplace.js";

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
