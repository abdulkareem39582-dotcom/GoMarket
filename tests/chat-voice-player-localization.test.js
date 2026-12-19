import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("voice player controls and playback errors use translation props", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /pauseLabel\s*:\s*|pauseLabel = "Pause voice message"/);
  assert.match(source, /aria-label=\{playing \? pauseLabel : playLabel\}/);
  assert.match(source, /aria-label=\{positionLabel\}/);
  assert.match(source, /<small>\{errorLabel\}<\/small>/);
  assert.match(source, /retryLabel/);
  assert.doesNotMatch(source, /aria-label="Play voice message"/);
  assert.doesNotMatch(source, /aria-label="Pause voice message"/);
});

test("voice player labels are translated in Georgian and Russian", () => {
  for (const key of [
    "Audio could not be played.",
    "Play voice message",
    "Pause voice message",
    "Voice message playback position"
  ]) {
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});

test("voice recording cleanup warnings and cancel controls are translated", () => {
  for (const key of [
    "The voice upload failed and its temporary audio could not be removed. Please contact support.",
    "Cancel recording"
  ]) {
    assert.notEqual(translate("KA", key), key);
    assert.notEqual(translate("RU", key), key);
  }
});
