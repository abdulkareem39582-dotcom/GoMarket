import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("older-history reaction results are discarded before changing state after account or chat switch", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function loadOlderMessages()");
  const end = source.indexOf("\n  const selected = useMemo", start);
  assert.ok(start >= 0 && end > start);
  const loader = source.slice(start, end);
  const query = loader.indexOf('from("message_reactions")');
  const guard = loader.indexOf("if (!isCurrentRequest())", query);
  const errorCheck = loader.indexOf("if (reactionError) throw reactionError;", query);
  const stateWrite = loader.indexOf("setReactions(current => ({ ...current, ...grouped }))", query);
  assert.ok(query >= 0);
  assert.ok(guard > query);
  assert.ok(errorCheck > guard);
  assert.ok(stateWrite > errorCheck);
  assert.match(loader.slice(guard, errorCheck), /hydratedForCleanup = \[\]/);
  assert.match(loader.slice(guard, errorCheck), /URL\.revokeObjectURL/);
});
