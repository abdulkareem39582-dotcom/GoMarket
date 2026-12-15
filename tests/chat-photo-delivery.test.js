import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Keep photo-delivery regression checks aligned with the current main chat contract.

test("chat photo signing failures are surfaced during history hydration and realtime delivery", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /imageLoadError = imageError\?\.message \|\| t\("Could not load shared photo\."\)/);
  assert.match(source, /if \(imageError \|\| !signed\?\.signedUrl\) next\.imageLoadError/);
});

test("failed chat photo loads can be retried for the still-selected conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function retryChatPhoto(message)");
  const end = source.indexOf("async function retryChatAudio(message)", start);
  const fn = source.slice(start, end);
  assert.match(fn, /selectedIdRef\.current/);
  assert.match(fn, /createSignedUrl\(message\.image_url, 3600\)/);
  assert.match(fn, /imageLoading: true/);
  assert.match(fn, /imageLoadError: ""/);
  assert.match(fn, /signedImage: signed\.signedUrl/);
  assert.match(fn, /imageLoadError: imageError\.message/);
});

test("chat photo retry is accessible from both error state and image element failure", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /onError=\{\(\)=>setMessages\(current=>current\.map\(item=>item\.id===m\.id/);
  assert.match(source, /onClick=\{\(\)=>retryChatPhoto\(m\)\}/);
});
