import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("incoming chat messages notify only when the page is hidden and permission is granted", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /next\.sender_id !== user\.id && document\.hidden && "Notification" in window && Notification\.permission === "granted"/);
  assert.match(messages, /new Notification\(t\("New message on GoMarket"\)/);
  assert.match(messages, /body: t\("Open GoMarket to read your new message\."\)/);
});

test("desktop message notification click returns focus to GoMarket", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /notification\.onclick = \(\) => \{\s*window\.focus\(\);\s*notification\.close\(\);\s*\}/);
});
