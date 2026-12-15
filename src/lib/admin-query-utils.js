export async function fetchAllAdminRows(createQuery, pageSize = 500) {
  if (typeof createQuery !== "function") {
    throw new TypeError("createQuery must be a function");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError("pageSize must be a positive integer");
  }

  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await createQuery().range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
}

export function paginateAdminRows(rows, page, pageSize = 25) {
  if (!Array.isArray(rows)) {
    throw new TypeError("rows must be an array");
  }
  if (!Number.isInteger(page) || page < 0) {
    throw new RangeError("page must be a non-negative integer");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError("pageSize must be a positive integer");
  }
  return rows.slice(page * pageSize, (page + 1) * pageSize);
}
