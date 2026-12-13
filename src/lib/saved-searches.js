export const SAVED_SEARCH_LIMIT = 10;

export function createSearchSnapshot(filters = {}) {
  return {
    search: String(filters.search || "").trim(),
    selectedCategory: filters.selectedCategory || "All",
    filterCity: filters.filterCity || "All",
    filterCondition: filters.filterCondition || "All",
    filterCurrency: filters.filterCurrency || "All",
    detailFilters: filters.detailFilters && typeof filters.detailFilters === "object" && !Array.isArray(filters.detailFilters)
      ? { ...filters.detailFilters }
      : {},
    minPrice: String(filters.minPrice || ""),
    maxPrice: String(filters.maxPrice || ""),
    sortBy: filters.sortBy || "newest",
  };
}

export function hasSearchCriteria(filters = {}) {
  const snapshot = createSearchSnapshot(filters);
  return Boolean(
    snapshot.search ||
    snapshot.selectedCategory !== "All" ||
    snapshot.filterCity !== "All" ||
    snapshot.filterCondition !== "All" ||
    snapshot.filterCurrency !== "All" ||
    snapshot.minPrice ||
    snapshot.maxPrice ||
    snapshot.sortBy !== "newest" ||
    Object.values(snapshot.detailFilters).some(value => value && value !== "All")
  );
}

export function normalizeSavedSearches(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(item => item && typeof item === "object" && typeof item.id === "string")
    .slice(0, SAVED_SEARCH_LIMIT)
    .map(item => ({
      id: item.id.slice(0, 80),
      name: String(item.name || "Saved search").slice(0, 100),
      createdAt: String(item.createdAt || ""),
      filters: createSearchSnapshot(item.filters || {}),
    }));
}

export function addSavedSearch(searches, filters, options = {}) {
  const snapshot = createSearchSnapshot(filters);
  const id = String(options.id || `search-${Date.now()}`);
  const name = String(options.name || buildSavedSearchName(snapshot)).trim().slice(0, 100);
  const next = [
    { id, name: name || "Saved search", createdAt: options.createdAt || new Date().toISOString(), filters: snapshot },
    ...normalizeSavedSearches(searches).filter(item => JSON.stringify(item.filters) !== JSON.stringify(snapshot)),
  ];
  return next.slice(0, SAVED_SEARCH_LIMIT);
}

export function removeSavedSearch(searches, id) {
  return normalizeSavedSearches(searches).filter(item => item.id !== id);
}

export function buildSavedSearchName(filters) {
  const snapshot = createSearchSnapshot(filters);
  const parts = [
    snapshot.search,
    snapshot.selectedCategory !== "All" ? snapshot.selectedCategory : "",
    snapshot.filterCity !== "All" ? snapshot.filterCity : "",
  ].filter(Boolean);
  return parts.join(" · ") || "All listings";
}

export function readSavedSearches(storage, key) {
  try {
    return normalizeSavedSearches(JSON.parse(storage?.getItem(key) || "[]"));
  } catch {
    return [];
  }
}

export function writeSavedSearches(storage, key, searches) {
  try {
    if (!storage || typeof storage.setItem !== "function") return false;
    storage.setItem(key, JSON.stringify(normalizeSavedSearches(searches)));
    return true;
  } catch {
    return false;
  }
}

export function getSavedSearchStorageKey(userId) {
  return `gomarket-saved-searches:${userId || "guest"}`;
}

export function restoreSearchSnapshot(savedSearch) {
  return createSearchSnapshot(savedSearch?.filters || {});
}

export function mergeSavedSearches(...collections) {
  const seen = new Set();
  const merged = [];
  for (const collection of collections) {
    for (const item of normalizeSavedSearches(collection)) {
      const key = JSON.stringify(item.filters);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged
    .sort((left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime())
    .slice(0, SAVED_SEARCH_LIMIT);
}
