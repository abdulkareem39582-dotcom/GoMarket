import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("initial conversation deep-link handling has a mounted ref", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const initialConversationHandledRef = useRef\(false\);/);
  assert.match(source, /if \(initialConversationId && !initialConversationHandledRef\.current\)/);
  assert.match(source, /initialConversationHandledRef\.current = true/);
});
