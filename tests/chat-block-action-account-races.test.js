import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat block action locks before confirmation and releases after completion", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const blockUserInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function blockUser()");
  const end = source.indexOf("\n  async function unblockUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /blockUserInFlightRef\.current\) return/);
  assert.ok(handler.indexOf("blockUserInFlightRef.current = true") < handler.indexOf("window.confirm"));
  assert.match(handler, /finally \{[\s\S]*?blockUserInFlightRef.current = false/);
});

test("chat block action captures and validates the initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function blockUser()");
  const end = source.indexOf("\n  async function unblockUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const blockerId = user\.id/);
  assert.match(handler, /const conversationId = selected\.id/);
  assert.match(handler, /const blockedId = selected\.otherUserId/);
  assert.match(handler, /selectedIdRef\.current !== conversationId/);
});

test("chat unblock action prevents duplicate operations and ignores changed accounts", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function unblockUser");
  const end = source.indexOf("\n  // Keep keyboard focus", start);
  const handler = source.slice(start, end);
  assert.match(handler, /unblockUserInFlightRef\.current\) return/);
  assert.match(handler, /if \(user\?\.id !== blockerId\) return/);
  assert.match(handler, /finally \{[\s\S]*?unblockUserInFlightRef.current = false/);
});
