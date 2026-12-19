import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("saved listings are fetched independently of the public search page", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /from\("favorites"\)[\s\S]*?select\("listing_id, listing:listings\(\*\)"\)/);
  assert.match(app, /\.eq\("user_id", user\.id\)[\s\S]*?\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(app, /const pageSize = 500/);
  assert.match(app, /while \(active && currentVersion === refreshVersion\)[\s\S]*?if \(page\.length < pageSize\) break/);
});

test("saved tab renders the complete saved set without public search filters or pagination", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /const displayedListings = showFavorites \? favoriteListings : filteredListings/);
  assert.match(app, /displayedListings\\.map\\(\\(item(?:,\\s*index)?\\)/);
  assert.match(app, /!showFavorites && hasMoreListings/);
  const filterStart = app.indexOf("const filteredListings = useMemo");
  const filterEnd = app.indexOf("const displayedListings =", filterStart);
  const filterBlock = app.slice(filterStart, filterEnd);
  assert.doesNotMatch(filterBlock, /showFavorites|favoriteIds/);
});

test("saved tab excludes listings that are no longer active or have expired", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /getActivePublicListings\(rows\.map\(\(row\) => row\.listing\)\.filter\(Boolean\)\)/);
  assert.match(app, /!listing\.expires_at \|\| new Date\(listing\.expires_at\)\.getTime\(\) > now/);
});

test("saved listing state is cleared when the account signs out", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(!user\?\.id\) \{[\s\S]*?setFavoriteIds\(\[\]\);[\s\S]*?setFavoriteListings\(\[\]\)/);
});

test("stale realtime refreshes cannot overwrite newer saved-list results", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /let refreshVersion = 0/);
  assert.match(app, /const currentVersion = \+\+refreshVersion/);
  assert.match(app, /while \(active && currentVersion === refreshVersion\)/);
  assert.match(app, /if \(!active \|\| currentVersion !== refreshVersion\) return/);
});

test("switching signed-in accounts clears previous saved listings before the next fetch", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("let refreshVersion = 0");
  const end = app.indexOf("useEffect(() => { try { localStorage", start);
  const effect = app.slice(app.lastIndexOf("useEffect(() => {", start), end);
  assert.match(effect, /setFavoriteIds\(\[\]\);\s*setFavoriteListings\(\[\]\);\s*let refreshVersion = 0/);
});

test("saved listing pages have deterministic ordering for tied timestamps", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("let refreshVersion = 0");
  const end = app.indexOf("useEffect(() => { try { localStorage", start);
  const effect = app.slice(start, end);
  assert.match(effect, /\.order\("created_at", \{ ascending: false \}\)\s*\.order\("listing_id", \{ ascending: false \}\)\s*\.range\(offset, offset \+ pageSize - 1\)/);
});


test("duplicate favorite clicks are ignored while the first mutation is pending", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /const favoriteMutationsRef = useRef\(new Set\(\)\)/);
  const start = app.indexOf("async function toggleFavorite(listing)");
  const end = app.indexOf("async function installGoMarket", start);
  const handler = app.slice(start, end);
  assert.match(handler, /favoriteMutationsRef\.current\.has\(id\)/);
  assert.match(handler, /favoriteMutationsRef\.current\.add\(id\)/);
  assert.match(handler, /finally \{[\s\S]*?favoriteMutationsRef\.current\.delete\(id\)/);
});
