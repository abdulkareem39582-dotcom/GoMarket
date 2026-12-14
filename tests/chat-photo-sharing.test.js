import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat photo uploads accept only supported image types up to five megabytes", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("\n  async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /\["image\/jpeg","image\/png","image\/webp"\]/);
  assert.match(send, /photo\.size>5\*1024\*1024/);
  assert.match(send, /\.from\("chat-photos"\)\.upload\(path,photo/);
  assert.match(send, /conversation_id:selectedId,sender_id:user\.id/);
});

test("photo previews use a temporary object URL and revoke it when replaced or removed", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(!photo\) \{ setPhotoPreviewUrl\(""\); return; \}/);
  assert.match(source, /URL\.createObjectURL\(photo\)/);
  assert.match(source, /return \(\) => URL\.revokeObjectURL\(url\)/);
});

test("photo links are generated for history, realtime arrivals, and newly sent photos", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const signingCalls = source.match(/createSignedUrl\([^\n]+,\s*3600\)/g) || [];
  assert.ok(signingCalls.length >= 4, "history, realtime, send and retry each generate a viewing link");
  assert.match(source, /if \(m\.image_url\) \{/);
  assert.match(source, /if\(next\.image_url\)\{/);
  assert.match(source, /if \(imagePath\) \{/);
});

test("a photo remains represented in the message when signing fails and offers a retry", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /next\.imageLoadError = imageError\?\.message \|\| t\("Could not load shared photo\."\)/);
  assert.match(source, /m\.image_url&&\(m\.signedImage\|\|m\.imageLoadError\|\|m\.imageLoading\)/);
  assert.match(source, /className="chat-photo-load-error"/);
  assert.match(source, /onClick=\{\(\)=>retryChatPhoto\(m\)\}/);
});

test("photo retry is scoped to the conversation and reports loading failures", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function retryChatPhoto(message)");
  const end = source.indexOf("\n  async function retryChatAudio", start);
  const retry = source.slice(start, end);
  assert.match(retry, /const conversationId = selectedIdRef\.current/);
  assert.match(retry, /createSignedUrl\(message\.image_url, 3600\)/);
  assert.match(retry, /selectedIdRef\.current !== conversationId/);
  assert.match(retry, /imageLoading: true/);
  assert.match(retry, /imageLoadError: imageError\.message/);
});

test("failed message insertion cleans up the uploaded photo, but successful messages retain it", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("\n  async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /let messageInserted = false/);
  assert.match(send, /messageInserted = true/);
  assert.match(send, /if\(imagePath && !messageInserted\) await supabase\.storage\.from\("chat-photos"\)\.remove\(\[imagePath\]\)/);
});

test("sent photos render in the conversation and can be opened in the image lightbox", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /className="chat-photo-open"/);
  assert.match(source, /onError=\{\(\)=>setMessages\(current=>current\.map\(item=>item\.id===m\.id/);
  assert.match(source, /onClick=\{\(\)=>setPreviewImage\(m\.signedImage\)\}/);
  assert.match(source, /className="chat-image-lightbox"/);
  assert.match(source, /alt=\{t\("Shared chat attachment"\)\}/);
});

test("photo attachments are removed only after the sender's message row is deleted", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function deleteMessage(message)");
  const end = source.indexOf("\n  async function saveContact", start);
  const deletion = source.slice(start, end);
  assert.ok(deletion.indexOf('.from("messages")') < deletion.indexOf('.from("chat-photos").remove'));
  assert.match(deletion, /\.eq\("sender_id",user\.id\)/);
  assert.match(deletion, /Promise\.allSettled\(cleanupTasks\)/);
});
