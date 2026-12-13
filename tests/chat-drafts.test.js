import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat drafts are isolated by conversation and cleared only after successful send", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const \[draftsByConversation, setDraftsByConversation\] = useState\(\{\}\)/);
  assert.match(messages, /const draft = draftsByConversation\[selectedId\] \|\| ""/);
  assert.match(messages, /setDraftsByConversation\(current => \(\{ \.\.\.current, \[selectedId\]: value \}\)\)/);
  assert.match(messages, /delete next\[selectedId\]/);
  assert.match(messages, /\[selectedId\]:\(current\[selectedId\]\|\|""\)\+emoji/);
});

test("switching conversations clears a pending photo and reply target", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /useEffect\(\(\) => \{ setReplyingTo\(null\); setPhoto\(null\); setPreviewImage\(""\); shouldAutoScrollRef\.current = true; \}, \[selectedId\]\)/);
});

test("the same chat photo can be selected again after removal", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /onChange=\{e=>\{setPhoto\(e\.target\.files\?\.\[0\]\|\|null\);e\.target\.value="";\}\}/);
});
