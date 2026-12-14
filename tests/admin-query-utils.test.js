import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllAdminRows } from "../src/lib/admin-query-utils.js";

test("fetchAllAdminRows reads every page in stable offset ranges", async () => {
  const pages = [
    [{ id: 1 }, { id: 2 }],
    [{ id: 3 }, { id: 4 }],
    [{ id: 5 }],
  ];
  const ranges = [];
  const result = await fetchAllAdminRows(
    () => ({
      range: async (from, to) => {
        ranges.push([from, to]);
        const pageIndex = from / 2;
        return { data: pages[pageIndex], error: null };
      },
    }),
    2,
  );

  assert.deepEqual(ranges, [[0, 1], [2, 3], [4, 5]]);
  assert.deepEqual(result, {
    data: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }],
    error: null,
  });
});

test("fetchAllAdminRows returns query errors without presenting partial rows", async () => {
  const failure = { message: "permission denied" };
  let calls = 0;
  const result = await fetchAllAdminRows(
    () => ({
      range: async () => {
        calls += 1;
        return calls === 1
          ? { data: [{ id: 1 }, { id: 2 }], error: null }
          : { data: null, error: failure };
      },
    }),
    2,
  );

  assert.equal(calls, 2);
  assert.deepEqual(result, { data: null, error: failure });
});

test("fetchAllAdminRows validates its query factory and page size", async () => {
  await assert.rejects(() => fetchAllAdminRows(null), TypeError);
  await assert.rejects(() => fetchAllAdminRows(() => ({}), 0), RangeError);
});
