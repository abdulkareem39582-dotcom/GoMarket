import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop notifications are created by the app-wide listener only once", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.equal((app.match(/new Notification\(ui\("New message on GoMarket"\)/g) || []).length, 1);
  assert.match(app, /gomarket-notifications-\$\{user\.id\}/);
  assert.doesNotMatch(messages, /gomarket-inbox-notifications-/);
  assert.match(app, /!document\.hidden \|\| !\("Notification" in window\) \|\| Notification\.permission !== "granted"/);
});

test("notification click returns focus and opens the matching conversation", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /notification\.onclick = \(\) => \{\s*window\.focus\(\);\s*setShowMyAds\(false\);\s*setSelectedListing\(null\);\s*setActiveConversationId\(conversation\.id\);\s*setShowMessages\(true\);\s*notification\.close\(\);\s*\}/);
});
