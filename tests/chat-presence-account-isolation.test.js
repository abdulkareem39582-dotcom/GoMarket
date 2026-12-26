import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("presence and typing callbacks are bound to their initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const marker = '  useEffect(() => {\n    if (!selectedId || !otherParticipantId)';
  const start = source.indexOf(marker);
  const end = source.indexOf("\n  function handleDraftChange", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = source.slice(start, end);
  assert.match(effect, /const requestedUserId = user\.id;/);
  assert.match(effect, /const conversationId = selectedId;/);
  assert.match(effect, /currentUserIdRef\.current === requestedUserId/);
  assert.match(effect, /selectedIdRef\.current === conversationId/);
  assert.match(effect, /if \(!isActive\(\)\) return;/);
  assert.match(effect, /await channel\.track\([\s\S]*?if \(!isActive\(\)\) return;/);
  assert.match(effect, /if \(!isActive\(\) \|\| payload\?\.user_id !== otherParticipantId\) return;/);
  assert.match(effect, /alive = false;/);
});
