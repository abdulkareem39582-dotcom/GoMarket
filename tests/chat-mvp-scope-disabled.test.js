import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CHAT_THEMES_ENABLED, VOICE_MESSAGE_RECORDING_ENABLED } from "../src/lib/feature-flags.js";

test("chat theme customization and new voice recording are deferred from the Batumi MVP", () => {
  assert.equal(CHAT_THEMES_ENABLED, false);
  assert.equal(VOICE_MESSAGE_RECORDING_ENABLED, false);
});

test("theme controls and voice recording are disabled while existing voice playback remains", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

  assert.match(messages, /if \(!CHAT_THEMES_ENABLED\) return "teal"/);
  assert.match(messages, /if \(!CHAT_THEMES_ENABLED\) return/);
  assert.match(messages, /CHAT_THEMES_ENABLED && \(/);
  assert.match(messages, /CHAT_THEMES_ENABLED && <button type="button" className="chat-theme-button"/);
  assert.match(messages, /CHAT_THEMES_ENABLED && showThemePicker/);

  assert.match(messages, /if \(!VOICE_MESSAGE_RECORDING_ENABLED\) return/);
  assert.match(messages, /VOICE_MESSAGE_RECORDING_ENABLED && <button/);
  assert.match(messages, /VOICE_MESSAGE_RECORDING_ENABLED && recording/);
  assert.match(messages, /VOICE_MESSAGE_RECORDING_ENABLED && voicePreview/);
  assert.match(messages, /<ChatAudioPlayer src=\{m\.signedAudio\}/);
});
