import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("account changes hide the previous inbox before the account-reset effect runs", () => {
  const guardIndex = messages.indexOf("if (previousUserIdRef.current !== user.id) {");
  const mainRenderIndex = messages.indexOf('return <div className="messages-backdrop"><section ref={dialogRef}');
  assert.ok(guardIndex >= 0 && mainRenderIndex > guardIndex);
  const guard = messages.slice(guardIndex, mainRenderIndex);
  assert.match(guard, /className="messages-window" role="status"/);
  assert.match(guard, /t\("Loading conversations…"\)/);
});

test("account changes invalidate old inbox requests and clear private chat state", () => {
  const effectStart = messages.indexOf("if (previousUserIdRef.current === user.id) return;");
  const effectEnd = messages.indexOf("useEffect(() => { loadConversations(); }, [user.id]);", effectStart);
  assert.ok(effectStart >= 0 && effectEnd > effectStart);
  const effect = messages.slice(effectStart, effectEnd);
  assert.match(effect, /previousUserIdRef.current = user.id/);
  assert.match(effect, /conversationLoadSequenceRef.current \+= 1/);
  assert.match(effect, /setMessages\(\[\]\)/);
  assert.match(effect, /setOtherContact\(null\)/);
  assert.match(effect, /setVoicePreview\(null\)/);
});
