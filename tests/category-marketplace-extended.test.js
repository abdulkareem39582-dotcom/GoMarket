import test from "node:test";
import assert from "node:assert/strict";
import { matchesCategoryFilters, validateCategoryDetails } from "../src/lib/category-marketplace.js";
import { translate } from "../src/i18n.js";

test("Real Estate filters include bathrooms, furnishing and rental period", () => {
  const apartment = { category: "Real Estate", details: { listingType: "For rent", bathrooms: "4+", furnishing: "Furnished", rentalPeriod: "Monthly", areaSqm: "82" } };
  assert.equal(matchesCategoryFilters(apartment, { bathrooms: "4+", furnishing: "Furnished", rentalPeriod: "Monthly" }), true);
  assert.equal(matchesCategoryFilters(apartment, { bathrooms: "3" }), false);
  assert.equal(matchesCategoryFilters(apartment, { furnishing: "Unfurnished" }), false);
  assert.equal(matchesCategoryFilters(apartment, { rentalPeriod: "Daily" }), false);
  assert.equal(matchesCategoryFilters({ ...apartment, details: { ...apartment.details, listingType: "For sale" } }, { rentalPeriod: "Monthly" }), false);
});

test("Real Estate area filters reject negative and contradictory ranges", () => {
  const property = { category: "Real Estate", details: { areaSqm: "75" } };
  assert.equal(matchesCategoryFilters(property, { minArea: "-1" }), false);
  assert.equal(matchesCategoryFilters(property, { maxArea: "-1" }), false);
  assert.equal(matchesCategoryFilters(property, { minArea: "80", maxArea: "60" }), false);
  assert.equal(matchesCategoryFilters(property, { minArea: "70", maxArea: "80" }), true);
});

test("Jobs filters include schedule and salary period and reject negative salary bounds", () => {
  const job = { category: "Jobs", currency: "GEL", details: { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", workSchedule: "Flexible", salaryPeriod: "Monthly", salaryMin: "1800", salaryMax: "2600", salaryCurrency: "GEL" } };
  assert.equal(matchesCategoryFilters(job, { workSchedule: "Flexible", salaryPeriod: "Monthly", minSalary: "2000", maxSalary: "3000" }), true);
  assert.equal(matchesCategoryFilters(job, { salaryPeriod: "Yearly" }), false);
  assert.equal(matchesCategoryFilters(job, { workSchedule: "Night shift" }), false);
  assert.equal(matchesCategoryFilters(job, { minSalary: "-1" }), false);
  assert.equal(matchesCategoryFilters(job, { maxSalary: "-1" }), false);
});

test("Jobs validation rejects unsupported salary periods and schedules", () => {
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "yes", salaryPeriod: "Never" }), /valid salary period/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example", employerConfirmed: "yes", workSchedule: "Never" }), /valid work schedule/i);
});

test("new Real Estate and Jobs filters are translated in Georgian and Russian", () => {
  for (const key of ["Bathrooms", "Furnishing", "Rental period", "Salary period", "Schedule"]) {
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});

test("new Jobs validation errors are translated in Georgian and Russian", () => {
  for (const key of ["Choose a valid salary period.", "Choose a valid work schedule."]) {
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});
