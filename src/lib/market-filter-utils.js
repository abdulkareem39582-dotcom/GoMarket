export function matchesPriceFilters(item, { currency = "All", minPrice = "", maxPrice = "" } = {}) {
  if (currency === "All") return !minPrice && !maxPrice;
  if ((item.currency || "GEL") !== currency) return false;
  const requestedMin = minPrice === "" ? null : Number(minPrice);
  const requestedMax = maxPrice === "" ? null : Number(maxPrice);
  if (requestedMin !== null && !Number.isFinite(requestedMin)) return false;
  if (requestedMax !== null && !Number.isFinite(requestedMax)) return false;
  if (requestedMin !== null && requestedMax !== null && requestedMax < requestedMin) return false;

  if (item.category === "Jobs") {
    const salaryMin = item.details?.salaryMin === "" || item.details?.salaryMin == null ? null : Number(item.details.salaryMin);
    const salaryMax = item.details?.salaryMax === "" || item.details?.salaryMax == null ? null : Number(item.details.salaryMax);
    if ((salaryMin !== null && !Number.isFinite(salaryMin)) || (salaryMax !== null && !Number.isFinite(salaryMax))) return false;
    if (salaryMin === null && salaryMax === null) return false;
    if (requestedMin !== null && salaryMax !== null && salaryMax < requestedMin) return false;
    if (requestedMax !== null && salaryMin !== null && salaryMin > requestedMax) return false;
    return true;
  }

  const price = Number(item.price);
  if (!Number.isFinite(price)) return false;
  if (requestedMin !== null && price < requestedMin) return false;
  if (requestedMax !== null && price > requestedMax) return false;
  return true;
}

export function matchesCategoryDetails(item, category, filters = {}) {
  const details = item?.details || {};
  const matches = (field) => !filters[field] || filters[field] === "All"
    || String(details[field] ?? "").trim().toLocaleLowerCase() === String(filters[field]).trim().toLocaleLowerCase();
  if (category === "Real Estate") return matches("propertyType") && matches("listingType") && matches("bedrooms");
  if (category === "Jobs") return matches("employmentType") && matches("workMode") && matches("experience");
  return true;
}
