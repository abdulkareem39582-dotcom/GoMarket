import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing cards prioritize the first image and defer offscreen image decoding", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /displayedListings\.map\(\(item, index\) => <article className="listing-card"/);
  assert.match(app, /loading=\{index < 3 \? "eager" : "lazy"\}/);
  assert.match(app, /fetchPriority=\{index === 0 \? "high" : "auto"\}/);
  assert.match(app, /decoding="async"/);
  assert.match(app, /className="listing-placeholder" hidden/);
});
