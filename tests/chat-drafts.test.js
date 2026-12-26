import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat drafts are isolated by conversation and cleared only after successful send", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const \[draftsByConversation, setDraftsByConversation\] = useState\(\{\}\)/);
  assert.match(messages, /const draft = draftsByConversation\[selectedId\] \|\| ""/);
  assert.match(messages, /setDraftsByConversation\(current => \(\{ \.\.\.current, \[selectedId\]: value \}\)\)/);
  assert.match(messages, /delete next\[conversationId\]/);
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

test("sending a message cannot overwrite another conversation's active UI", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendMessage(event) {");
  const end = messages.indexOf("\n  async function toggleReaction", start);
  const send = messages.slice(start, end);
  assert.match(send, /const conversationId = selectedId/);
  assert.match(send, /conversation_id:conversationId/);
  assert.match(send, /if \(currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) setMessages/);
  assert.match(send, /if \(currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{/);
  assert.match(send, /setPhoto\(current => current === photoToSend \? null : current\)/);
  assert.match(send, /setReplyingTo\(current =>/);
  assert.match(send, /delete next\[conversationId\]/);
});

test("text and photo send errors do not appear in a newly selected conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendMessage(event) {");
  const end = messages.indexOf("\n  async function toggleReaction", start);
  assert.match(messages.slice(start, end), /if \(currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{\s*setError\(cleanupFailed/);
});

test("sending preserves newer text, photo, and reply changes made while upload is pending", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendMessage(event) {");
  const end = messages.indexOf("\n  async function toggleReaction", start);
  const send = messages.slice(start, end);
  assert.match(send, /const draftToSend = draft/);
  assert.match(send, /const photoToSend = photo/);
  assert.match(send, /const replyToSend = replyingTo/);
  assert.match(send, /if \(currentUserIdRef\.current !== user\.id \|\| current\[conversationId\] !== draftToSend\) return current/);
  assert.match(send, /setPhoto\(current => current === photoToSend \? null : current\)/);
  assert.match(send, /contentType:\s*photoToSend\.type/);
  assert.match(send, /setReplyingTo\(current => \(current\?\.id \|\| null\) === \(replyToSend\?\.id \|\| null\)/);
});

test("message uploads and inserts use the composer snapshot captured at send time", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendMessage(event) {");
  const end = messages.indexOf("\n  async function toggleReaction", start);
  const send = messages.slice(start, end);
  assert.match(send, /const draftToSend = draft/);
  assert.match(send, /const photoToSend = photo/);
  assert.match(send, /const replyToSend = replyingTo/);
  assert.match(send, /body:draftToSend\.trim\(\)/);
  assert.match(send, /upload\(path,\s*photoToSend,/);
  assert.match(send, /reply_to_id:replyToSend\?\.id/);
});

test("text send busy state is scoped to the originating conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const \[sendingConversationIds, setSendingConversationIds\] = useState\(\[\]\)/);
  assert.match(messages, /const sending = sendingConversationIds\.includes\(selectedId\)/);
  assert.match(messages, /setSendingConversationIds\(current => current\.includes\(conversationId\) \? current : \[\.\.\.current, conversationId\]\)/);
  assert.match(messages, /setSendingConversationIds\(current => current\.filter\(id => id !== conversationId\)\)/);
});
