import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat photo and voice uploads have server-side per-user rolling limits", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261211020000_rate_limit_chat_attachment_uploads.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /create table if not exists private\.chat_attachment_upload_events/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table private\.chat_attachment_upload_events from public, anon, authenticated/i);
  assert.match(sql, /new\.bucket_id not in \('chat-photos', 'chat-audio'\)/i);
  assert.match(sql, /storage\.foldername\(new\.name\)/i);
  assert.match(sql, /when 'chat-photos' then 30/i);
  assert.match(sql, /when 'chat-audio' then 10/i);
  assert.match(sql, /pg_advisory_xact_lock/i);
  assert.match(sql, /occurred_at > now\(\) - interval '24 hours'/i);
  assert.match(sql, /before insert on storage\.objects/i);
  assert.match(sql, /when \(new\.bucket_id in \('chat-photos', 'chat-audio'\)\)/i);
});

test("chat attachment rate-limit function is not client-callable", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261211020000_rate_limit_chat_attachment_uploads.sql", import.meta.url),
    "utf8",
  );

  assert.match(
    sql,
    /revoke all on function private\.enforce_chat_attachment_upload_rate_limit\(\) from public, anon, authenticated/i,
  );
});


test("chat upload limit errors are translated for photo and voice messages", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(messages, /function getChatUploadError/);
  assert.match(messages, /setError\(getChatUploadError\(error, t, t\("Could not send message/);
  assert.match(messages, /setError\(getChatUploadError\(e, t, e\.message/);
  assert.match(i18n, /ამ ტიპის ჩატის ფაილების ატვირთვის ლიმიტი ამოწურულია/);
  assert.match(i18n, /Вы достигли лимита загрузки вложений этого типа/);
});

test("saved chat attachments are not deleted after playback or signing errors", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const voiceStart = messages.indexOf("async function sendVoiceMessage()");
  const photoStart = messages.indexOf("async function sendMessage(event)");
  const voice = messages.slice(voiceStart, messages.indexOf("function discardVoiceMessage()", voiceStart));
  const photo = messages.slice(photoStart, messages.indexOf("async function toggleReaction", photoStart));
  assert.match(voice, /messageInserted = true/);
  assert.match(voice, /next\.signedAudio = await loadChatAudio\(audioPath\)/);
  assert.match(voice, /audioPath && !messageInserted/);
  assert.match(photo, /messageInserted = true/);
  assert.match(photo, /imagePath && !messageInserted/);
});


test("voice messages are checked against the private audio bucket size limit before upload", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  const start = messages.indexOf("async function sendVoiceMessage()");
  const end = messages.indexOf("function discardVoiceMessage()", start);
  const voice = messages.slice(start, end);
  assert.match(voice, /preview\.blob instanceof Blob/);
  assert.match(voice, /preview\.blob\.size > 10 \* 1024 \* 1024/);
  assert.ok(voice.indexOf("preview.blob.size > 10 * 1024 * 1024") < voice.indexOf('.from("chat-audio").upload'));
  assert.match(i18n, /ხმოვანი ჩანაწერის ზომა არ უნდა აღემატებოდეს 10 მბ-ს/);
  assert.match(i18n, /Размер голосовой записи не должен превышать 10 МБ/);
});

test("chat photo send treats signing as best-effort after message insert and contains cleanup failures", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("async function toggleReaction", start);
  const handler = source.slice(start, end);
  const inserted = handler.indexOf("messageInserted = true");
  const signing = handler.indexOf("createSignedUrl(imagePath, 3600)");
  const catchStart = handler.indexOf("} catch (error) {");
  const cleanup = handler.indexOf('supabase.storage.from("chat-photos").remove([imagePath])');
  assert.ok(inserted >= 0 && signing > inserted, "photo signing follows successful message insertion");
  assert.match(handler.slice(signing - 180, signing + 420), /try \{[\s\S]*createSignedUrl[\s\S]*catch \{[\s\S]*signedImage: ""/);
  assert.ok(cleanup > catchStart, "cleanup only occurs in the send failure handler");
  assert.match(handler.slice(catchStart), /try \{[\s\S]*remove\(\[imagePath\]\)[\s\S]*catch \{[\s\S]*console\.warn/);
});
