import test from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/i18n.js";

const listingValues = [
  "Car", "SUV", "Motorcycle", "Truck", "Van", "Bus", "Special machinery",
  "LPG", "CNG", "CVT", "Semi-automatic", "FWD", "RWD", "AWD", "4WD",
  "64 GB", "128 GB", "256 GB", "512 GB", "1 TB", "2 TB",
  "Not applicable", "Valid warranty", "No warranty", "Unknown",
  "e.g. Toyota", "e.g. Prius", "e.g. 2018", "e.g. 85000", "e.g. 1.8",
  "e.g. Apple, Samsung, Sony", "e.g. iPhone 15 Pro", "e.g. Black",
  "Brand (optional)", "e.g. Wood, metal", "e.g. 120 × 60 × 75 cm",
  "e.g. White", "e.g. M, EU 42", "e.g. L, 27.5 inch",
  "e.g. Batumi and nearby areas"
];

for (const language of ["KA", "RU"]) {
  test(language + " translates every vehicle, specification and listing example value", () => {
    for (const value of listingValues) {
      assert.notEqual(translate(language, value), value, language + " is missing: " + value);
    }
  });
}
