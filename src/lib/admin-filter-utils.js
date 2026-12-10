export function filterAdminRecords(records, { query = "", status = "all", getSearchText = record => Object.values(record || {}).join(" ") } = {}) {
  const normalizedQuery = String(query).trim().toLocaleLowerCase();
  return (Array.isArray(records) ? records : []).filter(record => {
    const recordStatus = record?.status || "open";
    if (status !== "all" && recordStatus !== status) return false;
    if (!normalizedQuery) return true;
    return String(getSearchText(record) || "").toLocaleLowerCase().includes(normalizedQuery);
  });
}

export function buildAdminDailyActivity(userRows = [], listingRows = [], now = new Date(), locale = "en-GB") {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 6);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    return {
      date,
      label: day.toLocaleDateString(locale, { weekday: "short", day: "numeric", timeZone: "UTC" }),
      users: userRows.filter(row => String(row.created_at || "").slice(0, 10) === date).length,
      listings: listingRows.filter(row => String(row.created_at || "").slice(0, 10) === date).length
    };
  });
}


export function buildAdminMarketplacePerformance(listings = []) {
  const rows = Array.isArray(listings) ? listings : [];
  const categoryCounts = new Map();
  const cityCounts = new Map();
  const currencyTotals = new Map();
  for (const listing of rows) {
    if (listing.status !== "active") continue;
    const category = String(listing.category || "Uncategorized").trim() || "Uncategorized";
    const city = String(listing.city || "Other").trim() || "Other";
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
    cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    const amount = Number(listing.price);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const currency = String(listing.currency || "GEL").toUpperCase();
    const current = currencyTotals.get(currency) || { currency, count: 0, total: 0, min: amount, max: amount };
    current.count += 1;
    current.total += amount;
    current.min = Math.min(current.min, amount);
    current.max = Math.max(current.max, amount);
    currencyTotals.set(currency, current);
  }
  const ranked = map => [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    sampleSize: rows.length,
    activeListings: rows.filter(row => row.status === "active").length,
    categories: ranked(categoryCounts).slice(0, 5),
    cities: ranked(cityCounts).slice(0, 5),
    askingPrices: [...currencyTotals.values()]
      .map(item => ({ ...item, average: item.total / item.count }))
      .sort((a, b) => a.currency.localeCompare(b.currency))
  };
}
