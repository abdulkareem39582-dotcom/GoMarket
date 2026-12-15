import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("conversation changes are included in Supabase Realtime publication", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215192000_enable_conversation_realtime.sql", import.meta.url), "utf8");
  assert.match(migration, /supabase_realtime/);
  assert.match(migration, /public\.conversations/);
  assert.match(migration, /pg_catalog\.pg_publication_tables/);
});

test("chat inbox refreshes when a participant conversation is created", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /table: "conversations"/);
  assert.match(source, /loadConversations\(\{ silent: true \}\)/);
});

test("global unread counts page conversations and batch message count requests", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const pageSize = 500/);
  assert.match(source, /\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(source, /ids\.slice\(index, index \+ 100\)/);
  assert.match(source, /table: "conversations"/);
});

test("message notifications page conversations and merge the newest unread messages", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const messageRows = \[\]/);
  assert.match(source, /messageRows\.sort/);
  assert.match(source, /\.slice\(0, 20\)/);
  assert.match(source, /table: "conversations"/);
});

test("conversation notification refresh runs inside the notification subscription", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const notificationStart = source.indexOf('const channel = supabase.channel(`gomarket-notifications-${user.id}`)');
  const notificationEnd = source.indexOf(".subscribe();", notificationStart);
  assert.ok(notificationStart >= 0 && notificationEnd > notificationStart);
  assert.match(source.slice(notificationStart, notificationEnd), /table: "conversations"/);
  assert.match(source.slice(notificationStart, notificationEnd), /loadNotifications\(\)/);
  const favoritesStart = source.indexOf('const channel = supabase.channel(`gomarket-favorites-${user.id}`)');
  const favoritesEnd = source.indexOf(".subscribe();", favoritesStart);
  assert.doesNotMatch(source.slice(favoritesStart, favoritesEnd), /loadNotifications/);
});
