import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
const cleanup = await readFile(new URL("../supabase/functions/cleanup-chat-attachments/index.ts", import.meta.url), "utf8");

test("chat cleanup helper invokes the Edge Function with the captured uploader token", () => {
  const start = messages.indexOf("async function cleanupChatAttachmentWithToken");
  const end = messages.indexOf("async function loadChatAudio", start);
  assert.ok(start >= 0 && end > start);
  const helper = messages.slice(start, end);
  assert.match(helper, /functions\.invoke\("cleanup-chat-attachments"/);
  assert.match(helper, /Authorization: "Bearer " \+ accessToken/);
  assert.match(helper, /data\?\.deleted !== true/);
});

test("photo and voice send flows capture the original session before upload and use it for failure cleanup", () => {
  const photoStart = messages.indexOf("async function sendMessage(event)");
  const photoEnd = messages.indexOf("async function toggleReaction", photoStart);
  const photo = messages.slice(photoStart, photoEnd);
  assert.ok(photo.indexOf("captureChatCleanupAccessToken()") < photo.indexOf('.from("chat-photos").upload'));
  assert.match(photo, /cleanupChatAttachmentWithToken\("chat-photos", imagePath, cleanupAccessToken\)/);

  const voiceStart = messages.indexOf("async function sendVoiceMessage()");
  const voiceEnd = messages.indexOf("function discardVoiceMessage()", voiceStart);
  const voice = messages.slice(voiceStart, voiceEnd);
  assert.ok(voice.indexOf("captureChatCleanupAccessToken()") < voice.indexOf('.from("chat-audio").upload'));
  assert.match(voice, /cleanupChatAttachmentWithToken\("chat-audio", audioPath, cleanupAccessToken\)/);
});

test("chat cleanup Edge Function uses only the caller-scoped client for Storage deletion", () => {
  assert.match(cleanup, /userClient\.auth\.getUser\(token\)/);
  assert.match(cleanup, /userClient\.storage[\s\S]*?\.from\(bucket\)[\s\S]*?\.remove\(\[path\]\)/);
  assert.doesNotMatch(cleanup, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|service_role/i);
  assert.match(cleanup, /segments\[0\] !== authData\.user\.id/);
  assert.match(cleanup, /ALLOWED_BUCKETS = new Set\(\["chat-photos", "chat-audio"\]\)/);
  assert.match(cleanup, /UUID_RE\.test\(segments\[1\]\)/);
});

test("message deletion captures the sender token and cleans attachments through the scoped Edge Function", () => {
  const start = messages.indexOf("async function deleteMessage(message)");
  const end = messages.indexOf("async function saveContact", start);
  assert.ok(start >= 0 && end > start);
  const deletion = messages.slice(start, end);
  assert.ok(deletion.indexOf("captureChatCleanupAccessToken()") < deletion.indexOf('.from("messages")'));
  assert.match(deletion, /cleanupChatAttachmentWithToken\("chat-photos", message\.image_url, cleanupAccessToken\)/);
  assert.match(deletion, /cleanupChatAttachmentWithToken\("chat-audio", message\.audio_url, cleanupAccessToken\)/);
  assert.doesNotMatch(deletion, /supabase\.storage\.from\("chat-(?:photos|audio)"\)\.remove/);
  assert.match(deletion, /if \(currentUserIdRef\.current === requestedUserId\)/);
});
