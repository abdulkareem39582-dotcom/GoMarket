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

test("all-conversation desktop notification text is translated in Georgian and Russian", async () => {
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(i18n, /"New message on GoMarket":"ახალი შეტყობინება GoMarket-ზე"/);
  assert.match(i18n, /"Open GoMarket to read your new message\.":"ახალი შეტყობინების წასაკითხად გახსენით GoMarket\."/);
  assert.match(i18n, /"New message on GoMarket":"Новое сообщение в GoMarket"/);
  assert.match(i18n, /"Open GoMarket to read your new message\.":"Откройте GoMarket, чтобы прочитать новое сообщение\."/);
});

test("desktop message notifications never expose the private message body", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("// This inbox-wide listener covers the selected conversation too");
  const end = messages.indexOf("  useEffect(() => {\n    if (!photo)", start);
  const listener = messages.slice(start, end);
  assert.match(listener, /body: t\("Open GoMarket to read your new message\."\)/);
  assert.doesNotMatch(listener, /incoming\.body/);
});
