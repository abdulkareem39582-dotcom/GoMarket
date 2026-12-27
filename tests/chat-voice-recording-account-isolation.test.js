import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("voice recording permission and callbacks are isolated to the initiating account and conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function startVoiceRecording()");
  const end = messages.indexOf("\n\n  function stopVoiceRecording()", start);
  assert.ok(start >= 0 && end > start, "voice recording handler should exist");
  const handler = messages.slice(start, end);

  assert.match(handler, /const recordingForUser = user\.id/);
  assert.match(handler, /const recordingForChat = selectedId/);
  assert.match(handler, /currentUserIdRef\.current === recordingForUser/);
  assert.match(handler, /selectedIdRef\.current === recordingForChat/);
  assert.match(handler, /const stream = await navigator\.mediaDevices\.getUserMedia/);
  assert.match(handler, /if \(!isCurrentRecording\(\)\) \{[\s\S]*?stream\.getTracks\(\)\.forEach\(track => track\.stop\(\)\)/);
  assert.match(handler, /recorder\.ondataavailable = event => \{\s*if \(isCurrentRecording\(\)/);
  assert.match(handler, /recorder\.onerror = event => \{[\s\S]*?if \(isCurrentRecording\(\)\) \{[\s\S]*?setError/);
  assert.match(handler, /if \(recordingStreamRef\.current === stream\) recordingStreamRef\.current = null/);
  assert.match(handler, /if \(mediaRecorderRef\.current === recorder\) \{[\s\S]*?recordingTimerRef\.current = null/);
  assert.match(handler, /if \(mediaRecorderRef\.current === recorder\) mediaRecorderRef\.current = null/);
  assert.match(handler, /recorder\.onstop = \(\) => \{[\s\S]*?if \(!isCurrentRecording\(\)\)/);
  assert.match(handler, /if \(!isCurrentRecording\(\)\) \{ URL\.revokeObjectURL\(previewUrl\); return; \}/);
  assert.match(handler, /catch \(e\) \{[\s\S]*?if \(isCurrentRecording\(\)\) \{[\s\S]*?setError/);
});
