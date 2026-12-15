import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { matchesCategoryFilters, validateCategoryDetails } from "../src/lib/category-marketplace.js";

test("Jobs posting rejects missing employer identity and invalid salary ranges", () => {
  assert.match(validateCategoryDetails("Jobs", { companyName: "", employerConfirmed: "yes" }), /authorized to publish/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "" }), /authorized to publish/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "yes", salaryMin: "-1" }), /cannot be negative/i);
  assert.match(validateCategoryDetails("Jobs", { companyName: "Example Ltd", employerConfirmed: "yes", salaryMin: "3000", salaryMax: "2000" }), /at least the minimum/i);
});

test("Jobs filters support on-site, remote and hybrid work arrangements", () => {
  for (const workMode of ["On-site", "Remote", "Hybrid"]) {
    const listing = { category: "Jobs", details: { workMode } };
    assert.equal(matchesCategoryFilters(listing, { workMode }), true);
    const otherMode = workMode === "On-site" ? "Remote" : "On-site";
    assert.equal(matchesCategoryFilters(listing, { workMode: otherMode }), false);
  }
});

test("Jobs listing details expose only the employer-provided contact fields", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /selectedListing\.details\?\.contactPhone \|\| selectedListing\.details\?\.contactEmail \|\| ui\("Message the employer"\)/);
});

test("Jobs form requires company name and explicit employer authorization", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /name="companyName"[^>]*required/);
  assert.match(app, /type="checkbox" required checked=\{categoryDetails\.employerConfirmed === "yes"\}/);
});
