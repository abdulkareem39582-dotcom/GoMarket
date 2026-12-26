import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const categories = [
  "all", "vehicles", "real-estate", "electronics", "home-garden",
  "fashion", "sports", "jobs", "services"
];

test("homepage category tiles use original local vector artwork", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /category-thumb category-thumb-all/);
  assert.match(app, /category-thumb"><img src=\{category\.image\}/);
  for (const category of categories) {
    const svg = await readFile(new URL(`../public/categories/${category}.svg`, import.meta.url), "utf8");
    assert.match(svg, /<svg\s+xmlns=/, `missing valid SVG artwork for ${category}`);
    assert.match(app, new RegExp(`/categories/${category}\\.svg`), `homepage is missing ${category} artwork`);
  }
});
