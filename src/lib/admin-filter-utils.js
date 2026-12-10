export function filterAdminRecords(records, { query = "", status = "all", getSearchText = record => Object.values(record || {}).join(" ") } = {}) {
  const normalizedQuery = String(query).trim().toLocaleLowerCase();
  return (Array.isArray(records) ? records : []).filter(record => {
    const recordStatus = record?.status || "open";
    if (status !== "all" && recordStatus !== status) return false;
    if (!normalizedQuery) return true;
    return String(getSearchText(record) || "").toLocaleLowerCase().includes(normalizedQuery);
  });
}
