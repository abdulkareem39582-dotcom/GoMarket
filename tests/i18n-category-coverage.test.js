import test from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/i18n.js";

const categoryKeys = [
  "Car",
  "SUV",
  "Motorcycle",
  "Truck",
  "Van",
  "Bus",
  "Special machinery",
  "LPG",
  "CNG",
  "CVT",
  "Semi-automatic",
  "FWD",
  "RWD",
  "AWD",
  "4WD",
  "64 GB",
  "128 GB",
  "256 GB",
  "512 GB",
  "1 TB",
  "2 TB",
  "Not applicable",
  "Valid warranty",
  "No warranty",
  "Unknown",
  "e.g. Toyota",
  "e.g. Prius",
  "e.g. 2018",
  "e.g. 85000",
  "e.g. 1.8",
  "e.g. Apple, Samsung, Sony",
  "e.g. iPhone 15 Pro",
  "e.g. Black",
  "Brand (optional)",
  "e.g. Wood, metal",
  "e.g. 120 × 60 × 75 cm",
  "e.g. White",
  "e.g. M, EU 42",
  "e.g. L, 27.5 inch",
  "e.g. Batumi and nearby areas"
];

test("category-specific vehicle, electronics, warranty and placeholder text is translated in Georgian", () => {
  for (const key of categoryKeys) assert.notEqual(translate("KA", key), key, "missing Georgian translation: " + key);
});

test("category-specific vehicle, electronics, warranty and placeholder text is translated in Russian", () => {
  for (const key of categoryKeys) assert.notEqual(translate("RU", key), key, "missing Russian translation: " + key);
});

test("English remains the stable source language and falls back to the original label", () => {
  for (const key of categoryKeys) assert.equal(translate("EN", key), key);
});
