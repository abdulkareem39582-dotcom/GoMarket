import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat user reporting locks before prompting or submitting", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const reportUserInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function reportUser()");
  const end = source.indexOf("\n  async function blockUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /reportUserInFlightRef\.current\) return/);
  assert.ok(handler.indexOf("reportUserInFlightRef.current = true") < handler.indexOf("window.prompt"));
  assert.match(handler, /finally \{[\s\S]*?reportUserInFlightRef\.current = false/);
});

test("chat user reports are bound to the initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function reportUser()");
  const end = source.indexOf("\n  async function blockUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const reporterId = user\.id/);
  assert.match(handler, /const conversationId = selected\.id/);
  assert.match(handler, /const reportedUserId = selected\.otherUserId/);
  assert.match(handler, /user\?\.id !== reporterId \|\| selectedIdRef\.current !== conversationId/);
});

test("chat user report errors are handled without stale conversation feedback", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function reportUser()");
  const end = source.indexOf("\n  async function blockUser", start);
  const handler = source.slice(start, end);
  assert.match(handler, /catch \{/);
  assert.match(handler, /setError\(reportError/);
  assert.match(handler, /cleanReason\.length < 3 \|\| cleanReason\.length > 1000/);
});
