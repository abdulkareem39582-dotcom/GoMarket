import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("voice playback controls and errors use localized labels in message and preview players", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("function ChatAudioPlayer(");
  const end = source.indexOf("\n\nexport default function Messages", start);
  const player = source.slice(start, end);
  assert.ok(player.includes("errorLabel"));
  assert.ok(player.includes("retryLabel"));
  assert.ok(player.includes("playLabel"));
  assert.ok(player.includes("pauseLabel"));
  assert.ok(player.includes("positionLabel"));
  assert.ok(!player.includes('aria-label="Play voice message"'));
  assert.ok(!player.includes("<small>Audio could not be played.</small>"));
  assert.ok(source.includes('errorLabel={t("Audio could not be played.")}'));
});

test("voice playback labels are translated into Georgian and Russian", async () => {
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.ok(i18n.includes('"Play voice message": "ხმოვანი შეტყობინების დაკვრა"'));
  assert.ok(i18n.includes('"Play voice message": "Воспроизвести голосовое сообщение"'));
  assert.ok(i18n.includes('"Audio could not be played.": "აუდიოს დაკვრა ვერ მოხერხდა."'));
  assert.ok(i18n.includes('"Audio could not be played.": "Не удалось воспроизвести аудио."'));
});
