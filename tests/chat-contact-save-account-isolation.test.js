import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("contact saves cannot update the newly active account's UI", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function saveContact(event){");
  const end = source.indexOf("\n  async function reportUser", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id;/);
  assert.match(handler, /if \(currentUserIdRef\.current !== requestedUserId\) return;/);
  assert.match(handler, /user_id:requestedUserId/);
  assert.match(handler, /await supabase\.from\("user_contact_details"\)\.upsert/);
  assert.match(handler, /await supabase\.from\("user_contact_details"\)\.upsert[\s\S]*?if \(currentUserIdRef\.current !== requestedUserId\) return;/);
});
