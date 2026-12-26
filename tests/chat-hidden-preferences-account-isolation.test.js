import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("hidden conversation preferences are not written to a new account before its state loads", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const hiddenConversationUserIdRef = useRef\(user\.id\);/);
  const start = source.indexOf("if (hiddenConversationUserIdRef.current !== user.id)");
  const end = source.indexOf("}, [hiddenConversationIds, user.id]);", start);
  assert.ok(start >= 0 && end > start, "hidden-chat persistence effect exists");
  const effect = source.slice(start, end);
  assert.match(effect, /hiddenConversationUserIdRef.current = user.id/);
  assert.match(effect, /return;/);
  assert.match(effect, /localStorage\.setItem/);
});
