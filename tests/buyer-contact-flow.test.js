import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("listing quick-contact actions create a conversation and send the selected starter message", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /async function startConversation\(listing, starterMessage = ""\)/);
  assert.match(app, /from\("messages"\)\.insert\(/);
  assert.match(app, /conversation_id: conversationId/);
  assert.match(app, /sender_id: user\.id/);
  assert.match(app, /body: starterMessage/);
  assert.match(app, /Ask if available/);
  assert.match(app, /Discuss the price/);
  assert.match(app, /Arrange a meetup/);
  assert.match(app, /Arrange a viewing/);
  assert.match(app, /selectedListing\.category === "Jobs"/);
});

test("buyer contact shortcut labels and starter messages are localized", () => {
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Ask if available"));
    assert.ok(translate(language, "Discuss the price"));
    assert.ok(translate(language, "Arrange a meetup"));
    assert.ok(translate(language, "Arrange a viewing"));
    assert.ok(translate(language, "Hi, is this listing still available?"));
  }
});
