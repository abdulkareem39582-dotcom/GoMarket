import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat follows new messages only while the reader is near the bottom", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const chatMessagesRef = useRef\(null\)/);
  assert.match(messages, /const shouldAutoScrollRef = useRef\(true\)/);
  assert.match(messages, /container\.scrollTo\(\{ top: container\.scrollHeight, behavior: messages\.length > 1 \? "smooth" : "auto" \}\)/);
  assert.match(messages, /element\.scrollHeight - element\.scrollTop - element\.clientHeight < 120/);
});

test("switching conversations resets chat auto-scroll to the latest message", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /setReplyingTo\(null\); setPhoto\(null\); setPreviewImage\(""\); shouldAutoScrollRef\.current = true/);
  assert.match(messages, /ref=\{chatMessagesRef\}/);
});
