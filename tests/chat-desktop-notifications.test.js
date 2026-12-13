import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop notifications are created by the inbox-wide listener only once", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.equal((messages.match(/new Notification\(t\("New message on GoMarket"\)/g) || []).length, 1);
  assert.match(messages, /gomarket-inbox-notifications-/);
  assert.match(messages, /!document\.hidden \|\| !\("Notification" in window\) \|\| Notification\.permission !== "granted"/);
});

test("notification click returns focus and opens the matching conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /notification\.onclick = \(\) => \{\s*window\.focus\(\);\s*setSelectedId\(incoming\.conversation_id\);\s*notification\.close\(\);\s*\}/);
});
