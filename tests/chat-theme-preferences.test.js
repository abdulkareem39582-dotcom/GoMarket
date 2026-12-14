import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat theme preferences are isolated by signed-in account on shared devices", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const themeStorageKey = user\?\.id \|\| "guest"/);
  assert.match(messages, /gomarket-chat-theme:\$\{themeStorageKey\}/);
  assert.match(messages, /gomarket-chat-themes:\$\{themeStorageKey\}/);
  assert.match(messages, /chat_theme: nextGlobal/);
  assert.match(messages, /chat_themes_by_id: Object\.fromEntries/);
});

test("chat supports a global default and a separate theme for each conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const activeThemeId = chatThemes\[selectedId\] \|\| globalTheme/);
  assert.match(messages, /const next = \{ \.\.\.chatThemes, \[selectedId\]: themeId \}/);
  assert.match(messages, /function resetSelectedChatTheme\(\)/);
  assert.match(messages, /setChatThemes\(\{\}\)/);
});

test("switching accounts reloads only that account's saved theme preferences", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const cachedGlobal = localStorage\.getItem\(\`gomarket-chat-theme:\$\{themeStorageKey\}\`\)/);
  assert.match(messages, /const cachedByChat = JSON\.parse\(localStorage\.getItem\(\`gomarket-chat-themes:\$\{themeStorageKey\}\`/);
  assert.match(messages, /setGlobalTheme\(validThemeIds\.has\(savedGlobal\) \? savedGlobal : deviceGlobal\)/);
  assert.match(messages, /\}, \[user\?\.id\]\)/);
});

test("chat theme preference writes are serialized", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /themeSaveQueueRef\.current = themeSaveQueueRef\.current\.catch\(\(\) => \{\}\)\.then\(async \(\) =>/);
  assert.match(source, /await themeSaveQueueRef\.current/);
});

test("theme preferences merge into the latest authenticated user metadata", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function persistChatThemePreferences");
  const end = source.indexOf("\n\n  function chooseChatTheme", start);
  const fn = source.slice(start, end);
  assert.match(fn, /supabase\.auth\.getUser\(\)/);
  assert.match(fn, /currentUser\.id !== user\?\.id/);
  assert.match(fn, /\.\.\.\(currentUser\.user_metadata \|\| \{\}\)/);
  assert.match(fn, /chat_theme: nextGlobal/);
  assert.match(fn, /chat_themes_by_id: Object\.fromEntries\(Object\.entries\(nextByChat\)\.slice\(-30\)\)/);
});
