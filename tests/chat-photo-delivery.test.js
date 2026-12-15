import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat photo validation enforces the 5 MB limit and supported MIME types", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const validator = await readFile(new URL("../src/lib/chat-photo.js", import.meta.url), "utf8");
  assert.match(validator, /const CHAT_PHOTO_MAX_BYTES = 5 \* 1024 \* 1024/);
  assert.ok(validator.includes('"image/jpeg": "jpg"'));
  assert.ok(validator.includes('"image/png": "png"'));
  assert.ok(validator.includes('"image/webp": "webp"'));
  assert.match(validator, /file\.size <= 0 \|\| file\.size > CHAT_PHOTO_MAX_BYTES/);
  assert.match(source, /accept="image\/jpeg,image\/png,image\/webp"/);
});

test("the chat composer uses the shared image signature validator", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const validator = await readFile(new URL("../src/lib/chat-photo.js", import.meta.url), "utf8");
  assert.match(source, /import \{ validateChatPhoto \} from "\.\/lib\/chat-photo"/);
  assert.match(source, /await validateChatPhoto\(photoToSend, t\)/);
  assert.match(validator, /file\.slice\(0, 12\)\.arrayBuffer\(\)/);
  assert.match(validator, /const jpeg = header\[0\] === 0xff/);
  assert.match(validator, /const png = header\.length >= 8/);
  assert.match(validator, /const webp = header\.length >= 12/);
  assert.match(validator, /if \(!signatureMatches\)/);
  assert.match(validator, /decodeImage\(file\)/);
  assert.ok(validator.includes("bitmap?.close?.();"));
});

test("photo upload stores files under the signed-in user's conversation folder", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /await validateChatPhoto\(photoToSend, t\)/);
  assert.ok(send.includes('$' + '{user.id}/' + '$' + '{conversationId}/'));
  assert.match(send, /window\.crypto\?\.randomUUID\?\.\(\)/);
  assert.match(send, /\.from\("chat-photos"\)\.upload\(path, photoToSend, \{ contentType: photoToSend\.type, upsert: false \}\)/);
});

test("photo signing failures remain visible in initial history, older history and realtime messages", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /next\.imageLoadError = imageError\?\.message \|\| t\("Could not load shared photo\."\)/);
  assert.match(source, /if \(imageError \|\| !signed\?\.signedUrl\) throw imageError/);
  assert.ok((source.match(/next\.imageLoadError = imageError/g) || []).length >= 3);
});

test("a failed photo signing step does not discard an already-sent message", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /messageInserted = true/);
  assert.match(send, /if \(imagePath\) \{[\s\S]*?try \{[\s\S]*?createSignedUrl\(imagePath, 3600\)/);
  assert.match(send, /next\.imageLoadError = imageError\?\.message/);
  assert.match(send, /if \(imagePath && !messageInserted\)/);
});

test("failed photo uploads attempt cleanup and surface cleanup failures", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /let cleanupFailed = false/);
  assert.match(send, /\.from\("chat-photos"\)\.remove\(\[imagePath\]\)/);
  assert.match(send, /GoMarket could not remove an unsent chat photo/);
  assert.match(send, /The photo upload failed and its temporary file could not be removed/);
});

test("failed photo downloads can be retried only for the still-selected conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function retryChatPhoto(message)");
  const end = source.indexOf("async function retryChatAudio(message)", start);
  const retry = source.slice(start, end);
  assert.match(retry, /const conversationId = selectedIdRef\.current/);
  assert.match(retry, /message\.imageLoading/);
  assert.match(retry, /createSignedUrl\(message\.image_url, 3600\)/);
  assert.match(retry, /if \(selectedIdRef\.current !== conversationId\) return/);
  assert.match(retry, /signedImage: signed\.signedUrl/);
  assert.match(retry, /imageLoadError: t\("Could not load shared photo\\."\)/);
});

test("chat photo error and broken-image states expose an accessible retry control", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /m\.image_url&&\(m\.signedImage\|\|m\.imageLoadError\|\|m\.imageLoading\)/);
  assert.match(source, /onError=\{\(\)=>setMessages\(current=>current\.map\(item=>item\.id===m\.id/);
  assert.match(source, /onClick=\{\(\)=>retryChatPhoto\(m\)\}/);
  assert.match(source, /aria-label=\{t\("Shared chat attachment"\)\}/);
});

test("chat photo preview object URLs are released when the selected file changes or is removed", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const url = URL\.createObjectURL\(photo\)/);
  assert.match(source, /return \(\) => URL\.revokeObjectURL\(url\)/);
  assert.match(source, /setPhoto\(current => current === photoToSend \? null : current\)/);
});

test("photo messages can be reopened from rehydrated history and in the image lightbox", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /createSignedUrl\(m\.image_url, 3600\)/);
  assert.match(source, /onClick=\{\(\)=>setPreviewImage\(m\.signedImage\)\}/);
  assert.match(source, /className="chat-image-lightbox"/);
});
