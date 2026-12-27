import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("private contact loading is isolated to its initiating account and participant", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  // Fetch private contact details only for the selected, unblocked conversation.");
  const end = source.indexOf("\n  async function sendMessage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = source.slice(start, end);
  assert.match(effect, /const requestedUserId = user\.id;/);
  assert.match(effect, /const requestedParticipantId = otherParticipantId;/);
  assert.match(effect, /currentUserIdRef\.current === requestedUserId/);
  assert.match(effect, /&& otherParticipantId === requestedParticipantId/);
  assert.match(effect, /if \(!isCurrentRequest\(\)\) return;/);
  assert.match(effect, /catch \{\s*if \(isCurrentRequest\(\)\) setError\(/);
  assert.match(effect, /\.eq\("user_id", requestedParticipantId\)/);
  assert.match(effect, /data\.user_id === requestedParticipantId && data\.user_id !== requestedUserId/);
  assert.match(effect, /return \(\) => \{ active = false; \};/);
});
