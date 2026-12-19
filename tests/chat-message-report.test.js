import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("message reports preserve a nullable message reference and prevent duplicates", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261219151000_add_message_level_user_reports.sql", import.meta.url), "utf8");
  assert.match(migration, /add column if not exists message_id uuid/i);
  assert.match(migration, /references public\.messages\(id\) on delete set null/i);
  assert.match(migration, /create unique index if not exists user_reports_reporter_message_unique/i);
  assert.match(migration, /grant insert \(message_id\)/i);
  assert.match(migration, /grant select \(message_id\)/i);
});

test("message report RLS requires the reported message to belong to the conversation and sender", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261219151000_add_message_level_user_reports.sql", import.meta.url), "utf8");
  assert.match(migration, /reporter_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /m\.conversation_id = user_reports\.conversation_id/i);
  assert.match(migration, /m\.sender_id = user_reports\.reported_user_id/i);
  assert.match(migration, /m\.sender_id <> \(select auth\.uid\(\)\)/i);
});

test("chat UI only reports another participant's message and includes the exact message ID", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /async function reportMessage\(message\)/);
  assert.match(source, /message\.sender_id === user\.id/);
  assert.match(source, /message_id: message\.id/);
  assert.match(source, /catch \{\s*setError\(t\("Could not submit your report/);
  assert.match(source, /onClick=\{\(\)=>reportMessage\(m\)\}/);
});

test("blocking clears the open chat snapshot immediately", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("const blocked = blockedByMe || blockedByOther;");
  const end = source.indexOf("// Fetch private contact details", start);
  const effect = source.slice(start, end);
  assert.match(effect, /if \(!blockRelationshipsLoaded \|\| !otherParticipantId \|\| otherParticipantId === user\.id \|\| blocked\)/);
  assert.match(effect, /setMessages\(\[\]\)/);
  assert.match(effect, /setSelectedId\(null\)/);
  assert.match(effect, /setOtherContact\(null\)/);
});

test("message reporting feedback is localized in Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(translations, /"Report message": "შეტყობინების გასაჩივრება"/);
  assert.match(translations, /"Report message": "Пожаловаться на сообщение"/);
  assert.match(translations, /"Message report submitted\. Thank you for helping keep GoMarket safe\."/);
  assert.match(translations, /"Жалоба на сообщение отправлена\./);
});
