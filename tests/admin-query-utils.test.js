import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllAdminRows } from "../src/lib/admin-query-utils.js";

test("fetchAllAdminRows reads every page in stable offset ranges", async () => {
  const pages = [[{ id: 1 }, { id: 2 }], [{ id: 3 }, { id: 4 }], [{ id: 5 }]];
  const ranges = [];
  const result = await fetchAllAdminRows(() => ({
    range: async (from, to) => {
      ranges.push([from, to]);
      return { data: pages[from / 2], error: null };
    }
  }), 2);
  assert.deepEqual(ranges, [[0, 1], [2, 3], [4, 5]]);
  assert.deepEqual(result, { data: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }], error: null });
});

test("fetchAllAdminRows discards partial rows after a later-page error", async () => {
  const failure = { message: "permission denied" };
  let calls = 0;
  const result = await fetchAllAdminRows(() => ({
    range: async () => {
      calls += 1;
      return calls === 1
        ? { data: [{ id: 1 }, { id: 2 }], error: null }
        : { data: null, error: failure };
    }
  }), 2);
  assert.equal(calls, 2);
  assert.deepEqual(result, { data: null, error: failure });
});

test("fetchAllAdminRows validates its query factory and page size", async () => {
  await assert.rejects(() => fetchAllAdminRows(null), TypeError);
  await assert.rejects(() => fetchAllAdminRows(() => ({}), 0), RangeError);
});

test("paginateAdminRows returns stable bounded slices", async () => {
  const { paginateAdminRows } = await import("../src/lib/admin-query-utils.js");
  const rows = Array.from({ length: 53 }, (_, index) => ({ id: index + 1 }));
  assert.deepEqual(paginateAdminRows(rows, 0).map(row => row.id), Array.from({ length: 25 }, (_, index) => index + 1));
  assert.deepEqual(paginateAdminRows(rows, 1).map(row => row.id), Array.from({ length: 25 }, (_, index) => index + 26));
  assert.deepEqual(paginateAdminRows(rows, 2).map(row => row.id), [51, 52, 53]);
  assert.deepEqual(paginateAdminRows(rows, 3), []);
});

test("paginateAdminRows validates page inputs", async () => {
  const { paginateAdminRows } = await import("../src/lib/admin-query-utils.js");
  assert.throws(() => paginateAdminRows(null, 0), TypeError);
  assert.throws(() => paginateAdminRows([], -1), RangeError);
  assert.throws(() => paginateAdminRows([], 0, 0), RangeError);
});
