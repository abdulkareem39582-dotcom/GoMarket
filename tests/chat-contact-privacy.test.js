import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat contact details are fetched only for the other participant", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  useEffect(() => {\n    let active = true;\n    const requestedUserId = user.id;");
  const end = messages.indexOf("\n\n  async function sendMessage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = messages.slice(start, end);
  assert.match(effect, /if \(!blockRelationshipsLoaded \|\| !requestedParticipantId \|\| requestedParticipantId === requestedUserId \|\| blocked\)/);
  assert.match(effect, /\.eq\("user_id", requestedParticipantId\)/);
  assert.match(effect, /data && data\.user_id === requestedParticipantId && data\.user_id !== requestedUserId \? data : null/);
  assert.match(effect, /\}, \[otherParticipantId, user\.id, blocked, blockRelationshipsLoaded\]\)/);
});

test("the contact card never falls back to the signed-in user's private contact record", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  useEffect(() => {\n    let active = true;\n    setOtherContact(null);");
  const end = messages.indexOf("\n\n  async function sendMessage", start);
  const effect = messages.slice(start, end);
  assert.doesNotMatch(effect, /setOtherContact\(myContact\)/);
  assert.doesNotMatch(effect, /setOtherContact\(contacts\[user\.id\]\)/);
});

test("photo attachment control is disabled when the conversation is blocked", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="chat-photo-picker"[^\n]*<input type="file"[^\n]*disabled=\{blocked\}/);
});
