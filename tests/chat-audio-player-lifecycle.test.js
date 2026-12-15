import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("replacing a voice message source releases only the previous blob URL", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const playerStart = messages.indexOf("function ChatAudioPlayer(");
  const playerEnd = messages.indexOf("\n\nexport default function Messages", playerStart);
  assert.ok(playerStart >= 0 && playerEnd > playerStart, "ChatAudioPlayer component exists");
  const player = messages.slice(playerStart, playerEnd);
  const cleanup = player.match(/useEffect\(\(\) => \(\) => \{([\s\S]*?)\}, \[([^\]]+)\]\);/);
  assert.ok(cleanup, "audio cleanup effect exists");
  assert.match(cleanup[1], /audio\.getAttribute\("src"\) === src/);
  assert.match(cleanup[1], /audio\.pause\(\)/);
  assert.match(cleanup[1], /audio\.removeAttribute\("src"\)/);
  assert.match(cleanup[1], /audio\.load\(\)/);
  assert.match(cleanup[1], /URL\.revokeObjectURL\(src\)/);
  assert.equal(cleanup[2].replace(/\s/g, ""), "activeAudioRef,src");
});

test("a stale source cleanup cannot clear the replacement source", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const playerStart = messages.indexOf("function ChatAudioPlayer(");
  const playerEnd = messages.indexOf("\n\nexport default function Messages", playerStart);
  const player = messages.slice(playerStart, playerEnd);
  assert.match(player, /audio && audio\.getAttribute\("src"\) === src/);
  assert.match(player, /React applies the replacement src/);
});

test("legacy WebM and OGG voice attachments are normalized when browser decoding supports them", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadChatAudio(path)");
  const end = messages.indexOf("\n\nfunction VerifiedBadge", start);
  const loader = messages.slice(start, end);
  assert.match(loader, /contentType\.startsWith\("audio\\/webm"\) \|\| contentType\.startsWith\("audio\\/ogg"\)/);
  assert.match(loader, /playableBlob = await convertAudioToWav\(playableBlob\)/);
  assert.match(loader, /catch \{[\s\S]*?Keep the original format/);
  assert.match(loader, /return URL\.createObjectURL\(playableBlob\)/);
});
