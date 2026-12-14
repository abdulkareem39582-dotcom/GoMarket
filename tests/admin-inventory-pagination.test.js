import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllAdminRows } from "../src/lib/admin-query-utils.js";

function queryFor(rows, errorAtOffset = null) {
  return () => ({
    range: async (from, to) => {
      if (from === errorAtOffset) return { data: null, error: new Error("query failed") };
      return { data: rows.slice(from, to + 1), error: null };
    }
  });
}

test("admin inventory pagination loads every page, not just the first 500 rows", async () => {
  const rows = Array.from({ length: 1234 }, (_, id) => ({ id }));
  const result = await fetchAllAdminRows(queryFor(rows));
  assert.equal(result.error, null);
  assert.equal(result.data.length, 1234);
  assert.equal(result.data[0].id, 0);
  assert.equal(result.data.at(-1).id, 1233);
});

test("admin inventory pagination handles an exact page boundary", async () => {
  const result = await fetchAllAdminRows(queryFor(Array.from({ length: 1000 }, (_, id) => id)));
  assert.equal(result.data.length, 1000);
});

test("admin inventory pagination returns an empty list for an empty table", async () => {
  const result = await fetchAllAdminRows(queryFor([]));
  assert.deepEqual(result, { data: [], error: null });
});

test("admin inventory pagination fails closed when a later page errors", async () => {
  const result = await fetchAllAdminRows(queryFor(Array.from({ length: 800 }, (_, id) => id), 500));
  assert.equal(result.data, null);
  assert.match(result.error.message, /query failed/);
});

test("admin inventory pagination rejects invalid page sizes", async () => {
  await assert.rejects(() => fetchAllAdminRows(queryFor([]), 0), RangeError);
});
