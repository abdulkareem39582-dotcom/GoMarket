import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CategoryFilterFields from "../src/CategoryFilterFields.js";
import {
  CATEGORY_FILTERS, matchesCategoryFilters, validateCategoryDetails,
  formatJobSalary, getVehicleDetailFields, getComparableListingPrice, getRentalPeriod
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

test("Vehicle filters support partial make, type, year range, fuel, transmission, customs and steering", () => {
  const car = { category: "Vehicles", details: { vehicleType: "Car", make: "Toyota", model: "Prius", year: "2018", fuelType: "Hybrid", transmission: "Automatic", customsStatus: "Cleared", steeringWheel: "Left" } };
  assert.equal(matchesCategoryFilters(car, { vehicleType: "Car", make: "toy", minYear: "2015", maxYear: "2020", fuelType: "Hybrid", transmission: "Automatic", customsStatus: "Cleared", steeringWheel: "Left" }), true);
  assert.equal(matchesCategoryFilters(car, { minYear: "2019" }), false);
  assert.equal(matchesCategoryFilters(car, { fuelType: "Diesel" }), false);
  assert.equal(matchesCategoryFilters({ category: "Vehicles", details: { subcategory: "SUV" } }, { vehicleType: "SUV" }), true);
});

test("Job filters match overlapping salary ranges, currency, employment and work mode", () => {
  const job = { category: "Jobs", currency: "GEL", details: { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", salaryMin: "1800", salaryMax: "2600", salaryCurrency: "GEL" } };
  assert.equal(matchesCategoryFilters(job, { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years", minSalary: "2000", maxSalary: "3000" }), true);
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
    for (const field of CATEGORY_FILTERS[category]) {
      if (category === "Real Estate" && field.name === "rentalPeriod") assert.equal(html.includes(field.name), false);
      else assert.ok(html.includes(field.name), category + " missing " + field.name);
    }
  const rentalHtml = renderToStaticMarkup(React.createElement(CategoryFilterFields, { category: "Real Estate", filters: { listingType: "For rent" }, onChange() {}, ui: (value) => value }));
  assert.ok(rentalHtml.includes("rentalPeriod"));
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
  const keys = ["More filters", "Vehicle type", "Steering wheel", "Salary currency", "Minimum salary", "Maximum salary", "Customs status", "Maximum salary must be at least the minimum salary."];
  const georgian = ["დამატებითი ფილტრები", "სატრანსპორტო საშუალების ტიპი", "საჭის მდებარეობა", "ხელფასის ვალუტა", "მინიმალური ხელფასი", "მაქსიმალური ხელფასი", "საბაჟო სტატუსი", "მაქსიმალური ხელფასი მინიმალურზე ნაკლები ვერ იქნება."];
  const russian = ["Дополнительные фильтры", "Тип транспорта", "Расположение руля", "Валюта зарплаты", "Минимальная зарплата", "Максимальная зарплата", "Таможенный статус", "Максимальная зарплата должна быть не меньше минимальной."];
  keys.forEach((key, index) => {
    assert.equal(translate("EN", key), key);
    assert.equal(translate("KA", key), georgian[index]);
    assert.equal(translate("RU", key), russian[index]);
  });
});


test("Real Estate rental period is available for rental details and defaults safely", () => {
  assert.equal(getRentalPeriod({ listingType: "For rent", rentalPeriod: "Daily" }), "Daily");
  assert.equal(getRentalPeriod({ listingType: "For rent", rentalPeriod: "Yearly" }), "Yearly");
  assert.equal(getRentalPeriod({ listingType: "For rent" }), "Monthly");
  assert.equal(getRentalPeriod({ listingType: "For sale", rentalPeriod: "Yearly" }), null);
  assert.equal(getRentalPeriod({ listingType: "For rent", rentalPeriod: "Unexpected" }), "Monthly");
});


test("Real Estate rental period filters apply only to rental listings", () => {
  const daily = { category: "Real Estate", details: { listingType: "For rent", rentalPeriod: "Daily" } };
  assert.equal(matchesCategoryFilters(daily, { listingType: "For rent", rentalPeriod: "Daily" }), true);
  assert.equal(matchesCategoryFilters(daily, { listingType: "For rent", rentalPeriod: "Monthly" }), false);
  assert.equal(matchesCategoryFilters({ category: "Real Estate", details: { listingType: "For sale" } }, { rentalPeriod: "Daily" }), false);
});

test("Rental period filter appears only after choosing For rent and is translated", () => {
  const sale = renderToStaticMarkup(React.createElement(CategoryFilterFields, { category: "Real Estate", filters: { listingType: "For sale" }, onChange() {} }));
  const rent = renderToStaticMarkup(React.createElement(CategoryFilterFields, { category: "Real Estate", filters: { listingType: "For rent" }, onChange() {} }));
  assert.equal(sale.includes("rentalPeriod"), false);
  assert.equal(rent.includes("rentalPeriod"), true);
  assert.equal(translate("KA", "Rental period"), "ქირავნობის პერიოდი");
  assert.equal(translate("RU", "Rental period"), "Срок аренды");
  for (const value of ["Daily", "Monthly", "Yearly"]) {
    assert.notEqual(translate("KA", value), value);
    assert.notEqual(translate("RU", value), value);
  }
});


test("Category-specific examples and options are translated in Georgian and Russian", () => {
  const translations = [
    ["Car", "ავტომობილი", "Автомобиль"],
    ["SUV", "ჯიპი", "Внедорожник"],
    ["LPG", "თხევადი გაზი (LPG)", "Сжиженный газ (LPG)"],
    ["CNG", "შეკუმშული ბუნებრივი გაზი (CNG)", "Сжатый природный газ (CNG)"],
    ["FWD", "წინა წამყვანი", "Передний привод"],
    ["RWD", "უკანა წამყვანი", "Задний привод"],
    ["Valid warranty", "მოქმედი გარანტია", "Действующая гарантия"],
    ["Brand (optional)", "ბრენდი (არასავალდებულო)", "Бренд (необязательно)"],
    ["e.g. Batumi and nearby areas", "მაგ., ბათუმი და მიმდებარე ტერიტორიები", "Например, Батуми и окрестности"]
  ];
  for (const [key, ka, ru] of translations) {
    assert.equal(translate("EN", key), key);
    assert.equal(translate("KA", key), ka, `Georgian translation missing for ${key}`);
    assert.equal(translate("RU", key), ru, `Russian translation missing for ${key}`);
  }
});
