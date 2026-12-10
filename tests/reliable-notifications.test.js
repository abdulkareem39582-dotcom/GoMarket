import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop message alerts are centralized and do not duplicate between app and chat", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(app, /table: "messages" \}, async payload =>/);
  assert.match(app, /gomarket-message-\$\{conversation\.id\}/);
  assert.match(app, /notification\.onclick = \(\) =>/);
  assert.match(app, /setActiveConversationId\(conversation\.id\)/);
  assert.match(app, /setShowMessages\(true\)/);
  assert.doesNotMatch(messages, /gomarket-all-message-notifications/);
});

test("desktop system alerts navigate to the relevant seller listing destination", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /notification\.onclick = async \(\) =>/);
  assert.match(app, /payload\.new\?\.type === "listing_expiring"/);
  assert.match(app, /setShowMyAds\(true\)/);
  assert.match(app, /payload\.new\?\.listing_id/);
  assert.match(app, /setSelectedListing\(data\)/);
});
