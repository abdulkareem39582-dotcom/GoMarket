const SEARCH_FIELDS = [
  "title", "city", "category", "description", "condition", "currency",
  "brand", "make", "model", "itemType", "vehicleType", "propertyType",
  "companyName", "employmentType", "district", "address", "requirements",
  "amenities", "serviceArea", "fuelType", "transmission", "storage",
  "color", "size", "material", "experience"
];

export function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .trim();
}

function collectDetailValues(value, output, depth = 0) {
  if (value == null || depth > 5) return;
  if (typeof value === "string" || typeof value === "number") {
    output.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectDetailValues(item, output, depth + 1));
    return;
  }
  if (typeof value === "object") {
    Object.entries(value).forEach(([key, item]) => {
      if (/^(id|user_id|seller_id|buyer_id|created_at|updated_at|photo_urls|image|url)$/i.test(key)) return;
      collectDetailValues(item, output, depth + 1);
    });
  }
}

export function getListingSearchIndex(listing = {}) {
  const values = SEARCH_FIELDS.map((field) => listing[field]);
  collectDetailValues(listing.details, values);
  const text = normalizeSearchText(values.filter((value) => value != null).join(" "));
  return {
    text,
    tokens: text.split(/\\s+/).filter(Boolean),
    compact: text.replace(/\\s+/g, "")
  };
}

function tokenMatches(queryToken, listingTokens) {
  return listingTokens.some((token) =>
    token === queryToken ||
    token.startsWith(queryToken) ||
    (queryToken.length >= 4 && token.includes(queryToken))
  );
}

export function matchesListingSearch(listing, query) {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const queryTokens = normalizedQuery.split(/\\s+/).filter(Boolean);
  const index = getListingSearchIndex(listing);
  if (queryTokens.every((token) => tokenMatches(token, index.tokens))) return true;

  // Also support model numbers typed without spaces, e.g. "iPhone15Pro".
  const compactQuery = normalizedQuery.replace(/\\s+/g, "");
  return compactQuery.length >= 4 && index.compact.includes(compactQuery);
}

export function getListingSearchScore(listing, query) {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return 0;
  const queryTokens = normalizedQuery.split(/\\s+/).filter(Boolean);
  const title = normalizeSearchText(listing?.title);
  const brandModel = normalizeSearchText([
    listing?.details?.brand, listing?.details?.make, listing?.details?.model,
    listing?.brand, listing?.make, listing?.model
  ].filter(Boolean).join(" "));
  const index = getListingSearchIndex(listing);
  if (!matchesListingSearch(listing, query)) return 0;

  let score = queryTokens.length * 10;
  if (title === normalizedQuery) score += 1000;
  else if (title.startsWith(normalizedQuery)) score += 500;
  else if (queryTokens.every((token) => tokenMatches(token, title.split(/\\s+/)))) score += 250;
  if (queryTokens.every((token) => tokenMatches(token, brandModel.split(/\\s+/)))) score += 150;
  if (index.compact.includes(normalizedQuery.replace(/\\s+/g, ""))) score += 75;
  return score;
}
