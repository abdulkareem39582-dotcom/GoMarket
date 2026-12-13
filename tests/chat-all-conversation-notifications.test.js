import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("inbox notifications listen for inserts across accessible conversations", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /gomarket-inbox-notifications-/);
  assert.match(messages, /event: "INSERT", schema: "public", table: "messages"/);
  assert.match(messages, /conversationsRef\.current\.find\(item => item\.id === incoming\.conversation_id\)/);
});

test("all-conversation notifications ignore own messages but include the currently open chat", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /incoming\.sender_id === user\.id/);
  assert.doesNotMatch(messages, /incoming\.conversation_id === selectedIdRef\.current/);
});

test("all-conversation notifications require a hidden page and granted permission", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /!document\.hidden \|\| !\("Notification" in window\) \|\| Notification\.permission !== "granted"/);
});

test("clicking an inbox notification opens the matching conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /setSelectedId\(incoming\.conversation_id\)/);
});
