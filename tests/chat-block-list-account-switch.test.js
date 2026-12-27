import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("late block-list responses from the previous account are ignored", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadBlockRelationships()");
  const end = source.indexOf("useEffect(() => { loadBlockRelationships(); }, [user.id]);", start);
  assert.ok(start >= 0 && end > start, "block relationship loader exists");
  const loader = source.slice(start, end);
  assert.match(loader, /const requestedUserId = user\.id/);
  assert.equal((loader.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length, 2);\n  assert.match(loader, /const isCurrentAccount = \(\) => currentUserIdRef\.current === requestedUserId/);
});
