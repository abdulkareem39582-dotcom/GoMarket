import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllRows, chunkValues } from "../src/lib/paginated-query-utils.js";

test("fetchAllRows reads stable pages until the final partial page", async () => {
  const pages = [[1, 2], [3, 4], [5]];
  const ranges = [];
  const result = await fetchAllRows(() => ({
    range: async (from, to) => {
      ranges.push([from, to]);
      return { data: pages[from / 2], error: null };
    }
  }), 2);
  assert.deepEqual(ranges, [[0, 1], [2, 3], [4, 5]]);
  assert.deepEqual(result, { data: [1, 2, 3, 4, 5], error: null });
});

test("fetchAllRows returns no partial dataset when a later page fails", async () => {
  let calls = 0;
  const failure = { message: "permission denied" };
  const result = await fetchAllRows(() => ({
    range: async () => {
      calls += 1;
      return calls === 1 ? { data: [1, 2], error: null } : { data: null, error: failure };
    }
  }), 2);
  assert.deepEqual(result, { data: null, error: failure });
});

test("chunkValues bounds IN-filter groups without losing order", () => {
  assert.deepEqual(chunkValues([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunkValues([], 2), []);
  assert.throws(() => chunkValues("not-an-array"), TypeError);
  assert.throws(() => chunkValues([1], 0), RangeError);
});

test("saved listing IDs use stable paginated reads", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /fetchAllRows\(\(\) => supabase\.from\("favorites"\)/);
  assert.match(app, /\.order\("listing_id", \{ ascending: true \}\)/);
});
