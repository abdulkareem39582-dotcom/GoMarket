export function matchesPriceFilters(item, { currency = "All", minPrice = "", maxPrice = "" } = {}) {
  // Price ranges are only comparable when the buyer has selected one currency.
  if (currency === "All") return !minPrice && !maxPrice;
  if ((item.currency || "GEL") !== currency) return false;

  const price = Number(item.price);
  if (!Number.isFinite(price)) return false;
  if (minPrice !== "" && price < Number(minPrice)) return false;
  if (maxPrice !== "" && price > Number(maxPrice)) return false;
  return true;
}

export function matchesCategoryDetails(item, category, filters = {}) {
  const details = item?.details || {};
  const matches = (field) => !filters[field] || filters[field] === "All"
    || String(details[field] ?? "").trim().toLocaleLowerCase() === String(filters[field]).trim().toLocaleLowerCase();

  if (category === "Real Estate") {
    return matches("propertyType") && matches("listingType") && matches("bedrooms");
  }
  if (category === "Jobs") {
    return matches("employmentType") && matches("workMode") && matches("experience");
  }
  return true;
}
