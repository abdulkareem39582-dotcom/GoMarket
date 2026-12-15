import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("changing the voice message source does not trigger player cleanup", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const playerStart = messages.indexOf("function ChatAudioPlayer(");
  const playerEnd = messages.indexOf("\n\nexport default function Messages", playerStart);
  assert.ok(playerStart >= 0 && playerEnd > playerStart, "ChatAudioPlayer component exists");

  const player = messages.slice(playerStart, playerEnd);
  const cleanup = player.match(/useEffect\(\(\) => \(\) => \{([\s\S]*?)\}, \[([^\]]+)\]\);/);
  assert.ok(cleanup, "audio cleanup effect exists");
  assert.match(cleanup[1], /audio\.pause\(\)/);
  assert.match(cleanup[1], /audio\.removeAttribute\("src"\)/);
  assert.match(cleanup[1], /audio\.load\(\)/);
  assert.match(cleanup[1], /audio\.getAttribute\("src"\) === src/);
  assert.match(cleanup[1], /URL\.revokeObjectURL\(src\)/);
  assert.equal(cleanup[2].replace(/\s/g, ""), "activeAudioRef,src", "cleanup releases the previous URL when src changes and the current URL on unmount");
});
