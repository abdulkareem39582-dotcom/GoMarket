import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("empty filtered pages explain when more database pages remain", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /!showFavorites && hasMoreListings \? ui\("No matching listings on this page\. Load more to continue searching\."\)/);
  assert.match(source, /!showFavorites && hasMoreListings && <div className="listing-pagination"/);
  assert.match(source, /onClick=\{loadMoreListings\}/);
});

test("paginated empty-state guidance is translated into Georgian and Russian", async () => {
  const source = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(source, /Object\.assign\(words\.KA,[\s\S]*No matching listings on this page/);
  assert.match(source, /Object\.assign\(words\.RU,[\s\S]*No matching listings on this page/);
});

test("public listing RPC failures are distinct from genuine empty results and expose retry", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const \[listingLoadError, setListingLoadError\] = useState\(false\)/);
  assert.match(source, /setListingLoadError\(true\)/);
  assert.match(source, /!showFavorites && listingLoadError && listings\.length === 0[\s\S]*?role="alert"[\s\S]*?requestListingPage\(0, false, listingRequestId\.current\)/);
  assert.match(source, /!showFavorites && listingLoadError && listings\.length > 0[\s\S]*?role="alert"[\s\S]*?onClick=\{loadMoreListings\}/);
});
