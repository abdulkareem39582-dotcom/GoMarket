import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("first message in a new conversation refreshes the inbox instead of being ignored", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf('supabase.channel("gomarket-inbox-updates-" + user.id)');
  const end = source.indexOf(".subscribe();", start);
  const handler = source.slice(start, end);
  assert.match(handler, /if \(!conversationId \|\| conversationId === selectedIdRef\.current\) return/);
  assert.match(handler, /void loadConversations\(\{ silent: true \}\)/);
  assert.doesNotMatch(handler, /if \(!conversationsRef\.current\.some\(conversation => conversation\.id === conversationId\)\) return/);
});

test("inbox realtime refresh is limited to messages visible to the signed-in participant", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /table: "messages"/);
  assert.match(source, /gomarket-inbox-updates-/);
  assert.match(source, /\.or\(\x60buyer_id\.eq\.\$\{ownerId\},seller_id\.eq\.\$\{ownerId\}\x60\)/);\n  assert.match(source, /const ownerId = user\.id/);\n  assert.match(source, /currentUserIdRef\.current === ownerId/);
});
