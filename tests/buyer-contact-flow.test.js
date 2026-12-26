import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("listing quick-contact actions send a contextual starter message into the conversation", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function startConversation\(listing, starterMessage = ""\)/);
  assert.match(app, /from\("messages"\)\.insert\(/);
  assert.match(app, /conversation_id: conversationId/);
  assert.match(app, /sender_id: requestedUserId/);
  assert.match(app, /body: starterMessage/);
  assert.match(app, /Ask if available/);
  assert.match(app, /Discuss the price/);
  assert.match(app, /Arrange a meetup/);
  assert.match(app, /Arrange a viewing/);
  assert.match(app, /selectedListing\.category === "Jobs"/);
  assert.match(app, /selectedListing\.category === "Real Estate"/);
});

test("buyer quick-contact labels and starter messages are localized in EN, KA and RU", () => {
  for (const language of ["EN", "KA", "RU"]) {
    for (const key of ["Ask if available", "Discuss the price", "Arrange a meetup", "Arrange a viewing", "Hi, is this listing still available?"]) {
      assert.ok(translate(language, key), language + ": " + key);
    }
  }
});
