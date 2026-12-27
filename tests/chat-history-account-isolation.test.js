import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("selected chat history and realtime subscription are bound to the active account", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  useEffect(() => {\n    if (!selectedId) {");
  const end = source.indexOf("\n  async function loadOlderMessages()", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = source.slice(start, end);
  assert.match(effect, /const requestedUserId = user\.id;/);
  assert.match(effect, /const isActive = \(\) => alive && currentUserIdRef\.current === requestedUserId\s*&& selectedIdRef\.current === selectedId/);
  assert.match(effect, /\},\[selectedId,messageHistoryRetry,user\.id\]\);/);
  assert.match(effect, /table:"messages",filter:\`conversation_id=eq\.\$\{selectedId\}\`\},async payload=>\{[\s\S]*?if \(!isActive\(\)\) \{/);
  assert.match(effect, /table:"message_reactions"\},async\(\)=>\{[\s\S]*?if \(!alive \|\| !ids\.length\) return;[\s\S]*?if \(!isActive\(\)\) return;/);
  assert.match(effect, /table:"messages",filter:\`conversation_id=eq\.\$\{selectedId\}\`\},payload=>\{[\s\S]*?if \(!updated\?\.id \|\| updated\.read_at == null\) return;/);
});
