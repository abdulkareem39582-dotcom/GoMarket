import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("photo sends stop before upload when the account or selected conversation is stale", () => {
  const start = messages.indexOf("async function sendMessage(event)");
  const end = messages.indexOf("async function toggleReaction", start);
  assert.ok(start >= 0 && end > start);
  const handler = messages.slice(start, end);
  const initialGuard = handler.indexOf("currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId");
  const upload = handler.indexOf('.from("chat-photos").upload');
  assert.ok(initialGuard >= 0 && upload > initialGuard);
});

test("photo sends re-check account and conversation after upload before inserting the message", () => {
  const start = messages.indexOf("async function sendMessage(event)");
  const end = messages.indexOf("async function toggleReaction", start);
  const handler = messages.slice(start, end);
  const upload = handler.indexOf('.from("chat-photos").upload');
  const postUploadGuard = handler.indexOf("currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId", upload + 1);
  const insert = handler.indexOf('supabase.from("messages").insert', upload);
  assert.ok(upload >= 0 && postUploadGuard > upload && insert > postUploadGuard);
  assert.match(handler.slice(postUploadGuard, insert), /Your account or conversation changed/);
});

test("voice sends re-check account and conversation after upload before inserting the message", () => {
  const start = messages.indexOf("async function sendVoiceMessage()");
  const end = messages.indexOf("function discardVoiceMessage()", start);
  assert.ok(start >= 0 && end > start);
  const handler = messages.slice(start, end);
  const upload = handler.indexOf('.from("chat-audio").upload');
  const postUploadGuard = handler.indexOf("currentUserIdRef.current !== user.id || selectedIdRef.current !== conversationId", upload + 1);
  const insert = handler.indexOf('supabase.from("messages").insert', upload);
  assert.ok(upload >= 0 && postUploadGuard > upload && insert > postUploadGuard);
  assert.match(handler, /crypto\?\.randomUUID\?\.\(\)/);
});


test("photo send completion cannot update inbox or drafts after an account switch", () => {
  const start = messages.indexOf("async function sendMessage(event)");
  const end = messages.indexOf("async function toggleReaction", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) setMessages/);
  assert.match(handler, /currentUserIdRef\.current !== user\.id \|\| current\[conversationId\] !== draftToSend/);
  assert.match(handler, /currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{/);
});

test("voice send completion cannot update inbox after an account switch", () => {
  const start = messages.indexOf("async function sendVoiceMessage()");
  const end = messages.indexOf("function discardVoiceMessage()", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{/);
});
