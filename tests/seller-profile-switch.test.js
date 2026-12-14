import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("seller profile remounts when the selected seller changes", () => {
  assert.match(
    appSource,
    /<SellerProfile key=\{sellerProfileId\} language=\{language\} sellerId=\{sellerProfileId\}/
  );
});
