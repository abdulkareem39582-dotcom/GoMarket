import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat contact saves prevent duplicate requests and always release the lock", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const saveContactInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function saveContact(event)");
  const end = source.indexOf("\n  async function reportUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /saveContactInFlightRef\.current\) return/);
  assert.ok(handler.indexOf("saveContactInFlightRef.current = true") < handler.indexOf("await supabase"));
  assert.match(handler, /finally \{[\s\S]*?saveContactInFlightRef.current = false/);
});

test("chat contact save results cannot update a different account", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function saveContact(event)");
  const end = source.indexOf("\n  async function reportUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const accountId = user\.id/);
  assert.match(handler, /user\?\.id !== accountId/);
  assert.match(handler, /user_id:accountId/);
});

test("chat contact save handles unexpected request failures", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function saveContact(event)");
  const end = source.indexOf("\n  async function reportUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /catch \{/);
  assert.match(handler, /Could not save your contact details/);
});
