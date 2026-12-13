import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop message notifications are owned by the app-wide listener, not the chat drawer", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(app, /gomarket-notifications-\$\{user\.id\}/);
  assert.match(app, /event: "INSERT", schema: "public", table: "messages"/);
  assert.doesNotMatch(messages, /gomarket-inbox-notifications-/);
});

test("app-wide desktop notifications ignore own messages and validate conversation membership", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf('const channel = supabase.channel(`gomarket-notifications-');
  const end = app.indexOf('table: "user_notifications"', start);
  const listener = app.slice(start, end);
  assert.match(listener, /message\?\.sender_id === user\.id/);
  assert.match(listener, /\[conversation\.buyer_id, conversation\.seller_id\]\.includes\(user\.id\)/);
  assert.match(listener, /!document\.hidden \|\| !\("Notification" in window\) \|\| Notification\.permission !== "granted"/);
});

test("desktop notification previews protect private message text and support opening the conversation", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf('const channel = supabase.channel(`gomarket-notifications-');
  const end = app.indexOf('table: "user_notifications"', start);
  const listener = app.slice(start, end);
  assert.match(listener, /new Notification\(ui\("New message on GoMarket"\)/);
  assert.match(listener, /body: ui\("Open GoMarket to read your new message\."\)/);
  assert.doesNotMatch(listener, /message\.body|senderName|listing\.title/);
  assert.match(listener, /setActiveConversationId\(conversation\.id\)/);
  assert.match(listener, /setShowMessages\(true\)/);
});

test("desktop message notification text is translated in Georgian and Russian", async () => {
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.ok(i18n.includes('"New message on GoMarket":"ახალი შეტყობინება GoMarket-ზე"'));
  assert.ok(i18n.includes('"Open GoMarket to read your new message.":"ახალი შეტყობინების წასაკითხად გახსენით GoMarket."'));
  assert.ok(i18n.includes('"New message on GoMarket":"Новое сообщение в GoMarket"'));
  assert.ok(i18n.includes('"Open GoMarket to read your new message.":"Откройте GoMarket, чтобы прочитать новое сообщение."'));
});
