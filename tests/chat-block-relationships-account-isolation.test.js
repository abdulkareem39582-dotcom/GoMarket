import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blocked-user relationship loading handles rejected requests without crossing accounts", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function loadBlockRelationships()");
  const end = source.indexOf("\n  useEffect(() => { loadBlockRelationships();", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id;/);
  assert.match(handler, /const isCurrentAccount = \(\) => currentUserIdRef\.current === requestedUserId;/);
  assert.match(handler, /if \(!isCurrentAccount\(\)\) return;/);
  assert.match(handler, /catch \{\s*if \(isCurrentAccount\(\)\) setError\(/);
  assert.equal((handler.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length, 2);
});
