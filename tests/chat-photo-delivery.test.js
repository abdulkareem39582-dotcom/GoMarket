import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat photo signing failures are surfaced during initial, older and realtime history loading", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.equal((source.match(/if \(imageError \|\| !signed\?\.signedUrl\) next\.imageLoadError/g) || []).length >= 3, true);
  const olderStart = source.indexOf("async function loadOlderMessages");
  const olderEnd = source.indexOf("const selected = useMemo", olderStart);
  assert.match(source.slice(olderStart, olderEnd), /imageLoadError = imageError\?\.message/);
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

test("photo signing failure after send preserves the saved message and offers retry", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const send = source.slice(start, end);
  assert.match(send, /messageInserted = true/);
  assert.match(send, /if \(imageError \|\| !signed\?\.signedUrl\) next\.imageLoadError/);
  assert.match(send, /imagePath && !messageInserted/);
  assert.match(source, /onClick=\{\(\)=>retryChatPhoto\(m\)\}/);
});

test("photo retry is available when signed URLs expire or the image element fails", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /onError=\{\(\)=>setMessages\(current=>current\.map\(item=>item\.id===m\.id/);
  assert.match(source, /m\.image_url&&\(m\.signedImage\|\|m\.imageLoadError\|\|m\.imageLoading\)/);
});

test("chat photo errors and retry labels are translated in all supported languages", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  for (const language of ["EN", "KA", "RU"]) {
    assert.match(translations, new RegExp("Object\\.assign\\(words\\." + language + ","));
  }
  assert.match(translations, /"გაზიარებული ფოტოს ჩატვირთვა ვერ მოხერხდა\."/);
  assert.match(translations, /"Не удалось загрузить общее фото\."/);
});

test("chat attachments remain image-only with the existing five-megabyte limit", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(source, /photoToSend\.size>5\*1024\*1024/);
});
