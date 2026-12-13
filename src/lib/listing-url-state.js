import { CATEGORY_FILTERS } from "./category-marketplace.js";

const CATEGORIES = ["All", "Vehicles", "Real Estate", "Electronics", "Home & Garden", "Fashion", "Sports", "Jobs", "Services"];
const CITIES = ["All", "Batumi", "Tbilisi", "Kutaisi", "Rustavi", "Zugdidi", "Gori", "Poti", "Telavi", "Other"];
const CONDITIONS = ["All", "New", "Used"];
const CURRENCIES = ["All", "GEL", "USD"];
const SORTS = ["newest", "price-low", "price-high"];
const DEFAULTS = Object.freeze({
  search: "",
  selectedCategory: "All",
  filterCity: "All",
  filterCondition: "All",
  filterCurrency: "All",
  minPrice: "",
  maxPrice: "",
  sortBy: "newest",
  detailFilters: {}
});

function cleanText(value, maxLength = 100) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanPrice(value) {
  const text = cleanText(value, 32);
  if (!text || !/^\\d+(?:\\.\\d{1,2})?$/.test(text)) return "";
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? String(number) : "";
}

function cleanDetails(category, rawDetails) {
  const fields = CATEGORY_FILTERS[category];
  if (!fields || !rawDetails || typeof rawDetails !== "object" || Array.isArray(rawDetails)) return {};
  const result = {};
  for (const field of fields) {
    const value = cleanText(rawDetails[field.name], 100);
    if (!value || value === "All") continue;
    if (field.options && !field.options.includes(value)) continue;
    if (field.type === "number" && !/^\\d+(?:\\.\\d{1,2})?$/.test(value)) continue;
    result[field.name] = value;
  }
  return result;
}

export function parseListingFiltersFromUrl(searchString = "") {
  const params = new URLSearchParams(searchString.startsWith("?") ? searchString.slice(1) : searchString);
  const selectedCategory = CATEGORIES.includes(params.get("category")) ? params.get("category") : "All";
  const filterCurrency = CURRENCIES.includes(params.get("currency")) ? params.get("currency") : "All";
  return {
    search: cleanText(params.get("q"), 256),
    selectedCategory,
    filterCity: CITIES.includes(params.get("city")) ? params.get("city") : "All",
    filterCondition: CONDITIONS.includes(params.get("condition")) ? params.get("condition") : "All",
    filterCurrency,
    minPrice: filterCurrency === "All" ? "" : cleanPrice(params.get("min")),
    maxPrice: filterCurrency === "All" ? "" : cleanPrice(params.get("max")),
    sortBy: SORTS.includes(params.get("sort")) ? params.get("sort") : "newest",
    detailFilters: (() => {
      try { return cleanDetails(selectedCategory, JSON.parse(params.get("details") || "{}")); }
      catch { return {}; }
    })()
  };
}

export function serializeListingFiltersToSearch(filters = {}) {
  const category = CATEGORIES.includes(filters.selectedCategory) ? filters.selectedCategory : "All";
  const currency = CURRENCIES.includes(filters.filterCurrency) ? filters.filterCurrency : "All";
  const params = new URLSearchParams();
  const search = cleanText(filters.search, 256);
  const city = CITIES.includes(filters.filterCity) ? filters.filterCity : "All";
  const condition = CONDITIONS.includes(filters.filterCondition) ? filters.filterCondition : "All";
  const min = currency === "All" ? "" : cleanPrice(filters.minPrice);
  const max = currency === "All" ? "" : cleanPrice(filters.maxPrice);
  const sort = SORTS.includes(filters.sortBy) ? filters.sortBy : "newest";
  const details = cleanDetails(category, filters.detailFilters);

  if (search) params.set("q", search);
  if (category !== "All") params.set("category", category);
  if (city !== "All") params.set("city", city);
  if (condition !== "All") params.set("condition", condition);
  if (currency !== "All") params.set("currency", currency);
  if (min) params.set("min", min);
  if (max) params.set("max", max);
  if (sort !== "newest") params.set("sort", sort);
  if (Object.keys(details).length) params.set("details", JSON.stringify(details));
  const query = params.toString();
  return query ? `?${query}` : "";
}

export { DEFAULTS as LISTING_URL_DEFAULTS };
