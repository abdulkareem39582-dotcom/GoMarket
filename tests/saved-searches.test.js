import test from "node:test";
import assert from "node:assert/strict";
import {
  addSavedSearch,
  buildSavedSearchName,
  createSearchSnapshot,
  getSavedSearchStorageKey,
  hasSearchCriteria,
  mergeSavedSearches,
  normalizeSavedSearches,
  readSavedSearches,
  removeSavedSearch,
  restoreSearchSnapshot,
  writeSavedSearches,
} from "../src/lib/saved-searches.js";

test("search snapshots keep supported filters and discard unrelated values", () => {
  assert.deepEqual(createSearchSnapshot({
    search: "  iphone  ",
    selectedCategory: "Electronics",
    filterCity: "Batumi",
    detailFilters: { brand: "Apple" },
    showFavorites: true,
    unknown: "ignored",
  }), {
    search: "iphone",
    selectedCategory: "Electronics",
    filterCity: "Batumi",
    filterCondition: "All",
    filterCurrency: "All",
    detailFilters: { brand: "Apple" },
    minPrice: "",
    maxPrice: "",
    sortBy: "newest",
  });
});

test("saved-search criteria detection ignores the default unfiltered state", () => {
  assert.equal(hasSearchCriteria({}), false);
  assert.equal(hasSearchCriteria({ selectedCategory: "Vehicles" }), true);
  assert.equal(hasSearchCriteria({ detailFilters: { fuel: "Diesel" } }), true);
});

test("adding a search deduplicates identical filters and keeps newest first", () => {
  const first = addSavedSearch([], { search: "iphone" }, { id: "one", createdAt: "2026-01-01" });
  const second = addSavedSearch(first, { search: "iphone" }, { id: "two", createdAt: "2026-01-02" });
  assert.equal(second.length, 1);
  assert.equal(second[0].id, "two");
  assert.equal(second[0].name, "iphone");
});

test("saved searches are capped and can be removed", () => {
  let searches = [];
  for (let i = 0; i < 12; i += 1) searches = addSavedSearch(searches, { search: String(i) }, { id: String(i) });
  assert.equal(searches.length, 10);
  assert.equal(searches[0].id, "11");
  assert.equal(removeSavedSearch(searches, "11").some(item => item.id === "11"), false);
});

test("malformed storage data is safely ignored and storage writes are bounded", () => {
  const storage = {
    value: "not-json",
    getItem() { return this.value; },
    setItem(_key, value) { this.value = value; },
  };
  assert.deepEqual(readSavedSearches(storage, "saved"), []);
  const searches = addSavedSearch([], { search: "car" }, { id: "car" });
  assert.equal(writeSavedSearches(storage, "saved", searches), true);
  assert.equal(readSavedSearches(storage, "saved")[0].id, "car");
  const failingStorage = { getItem() { return "[]"; }, setItem() { throw new Error("quota exceeded"); } };
  assert.equal(writeSavedSearches(failingStorage, "saved", searches), false);
  assert.equal(writeSavedSearches(null, "saved", searches), false);
});

test("restore snapshots return a safe copy and storage keys are user scoped", () => {
  const source = { filters: { search: "car", detailFilters: { make: "BMW" } } };
  const restored = restoreSearchSnapshot(source);
  restored.detailFilters.make = "Audi";
  assert.equal(source.filters.detailFilters.make, "BMW");
  assert.equal(getSavedSearchStorageKey("user-1"), "gomarket-saved-searches:user-1");
  assert.equal(getSavedSearchStorageKey(null), "gomarket-saved-searches:guest");
});

test("saved-search names use the most recognizable filter labels", () => {
  assert.equal(buildSavedSearchName({ search: "  iphone ", selectedCategory: "Electronics", filterCity: "Batumi" }), "iphone · Electronics · Batumi");
});


test("merging saved searches prioritizes account rows and deduplicates device copies", () => {
  const account = addSavedSearch([], { search: "iphone" }, { id: "account-id", createdAt: "2026-12-13" });
  const device = addSavedSearch([], { search: "iphone" }, { id: "device-id", createdAt: "2026-12-12" });
  const guest = addSavedSearch([], { search: "BMW" }, { id: "guest-id", createdAt: "2026-12-11" });
  const merged = mergeSavedSearches(account, device, guest);
  assert.deepEqual(merged.map(item => item.id), ["account-id", "guest-id"]);
  const newestDevice = addSavedSearch([], { search: "Tesla" }, { id: "newer-device", createdAt: "2026-12-14" });
  const olderAccount = addSavedSearch([], { search: "Volvo" }, { id: "older-account", createdAt: "2026-12-10" });
  assert.deepEqual(mergeSavedSearches(olderAccount, newestDevice).map(item => item.id), ["newer-device", "older-account"]);
});

test("merging saved searches respects the ten-search account limit", () => {
  const many = Array.from({ length: 12 }, (_, index) => ({ id: String(index), name: String(index), filters: { search: String(index) } }));
  assert.equal(mergeSavedSearches(many).length, 10);
});
