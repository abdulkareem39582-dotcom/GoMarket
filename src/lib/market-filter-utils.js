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
