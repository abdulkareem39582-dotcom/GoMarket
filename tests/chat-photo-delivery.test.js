import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("the chat composer uses signature validation before uploading photos", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const validator = await readFile(new URL("../src/lib/chat-photo.js", import.meta.url), "utf8");
  assert.ok(source.includes('import { validateChatPhoto } from "./lib/chat-photo"'));
  assert.ok(source.includes("await validateChatPhoto(photoToSend, t)"));
  assert.ok(validator.includes("file.slice(0, 12).arrayBuffer()"));
  assert.ok(validator.includes("const jpeg = header[0] === 0xff"));
  assert.ok(validator.includes("const png = header.length >= 8"));
  assert.ok(validator.includes("const webp = header.length >= 12"));
  assert.ok(validator.includes("bitmap?.close?.();"));
});

test("photo uploads use opaque names inside the signed-in user's conversation folder", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.ok(send.includes("${user.id}/${conversationId}/"));
  assert.ok(send.includes("window.crypto?.randomUUID?.()"));
  assert.ok(send.includes('.from("chat-photos").upload(path, photoToSend, { contentType: photoToSend.type, upsert: false })'));
});

test("photo signing failures remain visible in history and realtime delivery", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok((source.match(/next\.imageLoadError = t\("Could not load shared photo\."\)/g) || []).length >= 3);
  assert.ok(source.includes("if (imageError || !signed?.signedUrl) throw imageError"));
});

test("a failed photo signing step does not discard an already-sent message", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.ok(send.includes("messageInserted = true"));
  assert.ok(send.includes("createSignedUrl(imagePath, 3600)"));
  assert.ok(send.includes('next.imageLoadError = t("Could not load shared photo.")'));
  assert.ok(send.includes("if (imagePath && !messageInserted)"));
});

test("failed photo downloads can be retried only for the still-selected conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function retryChatPhoto(message)");
  const end = source.indexOf("async function retryChatAudio(message)", start);
  const retry = source.slice(start, end);
  assert.ok(retry.includes("const conversationId = selectedIdRef.current"));
  assert.ok(retry.includes("message.imageLoading"));
  assert.ok(retry.includes("createSignedUrl(message.image_url, 3600)"));
  assert.ok(retry.includes("const isCurrentRequest = () => currentUserIdRef.current === requestedUserId"));\n  assert.ok(retry.includes("if (!isCurrentRequest()) return"));
  assert.ok(retry.includes("signedImage: signed.signedUrl"));
  assert.ok(retry.includes('imageLoadError: t("Could not load shared photo.")'));
});

test("chat photo error and broken-image states expose an accessible retry control", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(source.includes("m.image_url&&(m.signedImage||m.imageLoadError||m.imageLoading)"));
  assert.ok(source.includes("onError={()=>setMessages(current=>current.map(item=>item.id===m.id"));
  assert.ok(source.includes('aria-label={t("Retry loading shared photo")}'));
  assert.ok(source.includes("onClick={()=>retryChatPhoto(m)}"));
});

test("failed chat photo cleanup is logged and surfaced to the sender", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /let cleanupFailed = false/);
  assert.match(send, /cleanupChatAttachmentWithToken\("chat-photos", imagePath, cleanupAccessToken\)/);
  assert.match(send, /GoMarket could not remove an unsent chat photo/);
  assert.match(send, /The photo upload failed and its temporary file could not be removed/);
});

test("chat photo preview object URLs are released when the selected file changes or is removed", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const url = URL\.createObjectURL\(photo\)/);
  assert.match(source, /return \(\) => URL\.revokeObjectURL\(url\)/);
  assert.match(source, /setPhoto\(current => current === photoToSend \? null : current\)/);
});

test("chat photo cleanup warnings are translated in Georgian and Russian", async () => {
  const { translate } = await import("../src/i18n.js");
  const warning = "The photo upload failed and its temporary file could not be removed. Please contact support.";
  assert.notEqual(translate("KA", warning), warning);
  assert.notEqual(translate("RU", warning), warning);
});

test("photo messages can be reopened from rehydrated history and in the image lightbox", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /createSignedUrl\(m\.image_url, 3600\)/);
  assert.match(source, /onClick=\{\(\)=>setPreviewImage\(m\.signedImage\)\}/);
  assert.match(source, /className="chat-image-lightbox"/);
});

test("chat photo signing failures are surfaced in initial, older and realtime history hydration", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok((source.match(/next\.imageLoadError = t\("Could not load shared photo\."\)/g) || []).length >= 3);
  const olderStart = source.indexOf("async function loadOlderMessages");
  const olderEnd = source.indexOf("const selected = useMemo", olderStart);
  assert.match(source.slice(olderStart, olderEnd), /imageLoadError = imageError\?\.message|imageLoadError = t\("Could not load shared photo\."/);
});

test("chat photo loading, retry and error labels are translated in English, Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  for (const key of ["Could not load shared photo.", "Loading shared photo…", "Retry", "Retry loading shared photo"]) {
    assert.ok(translations.includes(JSON.stringify(key)), key + " has a translation entry");
  }
  assert.match(translations, /"გაზიარებული ფოტო იტვირთება…"/);
  assert.match(translations, /"Загрузка общего фото…"/);
});
