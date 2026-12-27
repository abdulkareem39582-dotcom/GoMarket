import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat reaction and contact-save actions handle rejected requests safely", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const reactionStart = source.indexOf("  async function toggleReaction(message, reaction) {");
  const reactionEnd = source.indexOf("\n  async function deleteMessage", reactionStart);
  const contactStart = source.indexOf("  async function saveContact(event){");
  const contactEnd = source.indexOf("\n  async function reportUser", contactStart);
  assert.notEqual(reactionStart, -1);
  assert.notEqual(reactionEnd, -1);
  assert.notEqual(contactStart, -1);
  assert.notEqual(contactEnd, -1);
  const reaction = source.slice(reactionStart, reactionEnd);
  const contact = source.slice(contactStart, contactEnd);
  assert.match(reaction, /try \{\s*const current =/);
  assert.match(reaction, /catch \{\s*if \(isCurrentRequest\(\)\) setError\(/);
  assert.match(reaction, /currentUserIdRef\.current === requestedUserId/);
  assert.match(reaction, /selectedIdRef\.current === conversationId/);
  assert.match(contact, /const requestedUserId = user\.id;/);
  assert.match(contact, /try \{\s*const \{error:saveError\}/);
  assert.match(contact, /catch \{\s*if \(currentUserIdRef\.current === requestedUserId\)/);
  assert.match(contact, /user_id:requestedUserId/);
});
