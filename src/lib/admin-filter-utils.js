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
