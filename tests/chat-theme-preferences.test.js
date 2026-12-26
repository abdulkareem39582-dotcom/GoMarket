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

test("chat theme account metadata writes are serialized and cannot cross account switches", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const themeSaveQueueRef = useRef\(Promise\.resolve\(\)\)/);
  assert.match(messages, /themeSaveQueueRef\.current = themeSaveQueueRef\.current\.catch\(\(\) => \{\}\)\.then\(async \(\) =>/);
  assert.match(messages, /supabase\.auth\.getUser\(\)/);
  assert.match(messages, /currentUser\.id !== user\.id/);
  assert.match(messages, /\.\.\.\(currentUser\.user_metadata \|\| \{\}\)/);
  assert.match(messages, /await themeSaveQueueRef\.current/);
});

test("new chat conversations use the default GoMarket teal theme", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /\{ id: "teal", label: t\("GoMarket Teal"\), bg: "#e7f5f1", mine: "#0d9488", mineText: "#101820"/);
  assert.match(messages, /return validThemeIds\.has\(cached\) \? cached : "teal"/);
});

function relativeLuminance(hex) {
  const channels = hex.replace("#", "").match(/.{2}/g).map(value => parseInt(value, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrastRatio(first, second) {
  const values = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("every chat theme has WCAG AA contrast for sent-message text and timestamps", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const start = messages.indexOf("const themeOptions = [");
  const end = messages.indexOf("\n  ];", start);
  const themeSource = messages.slice(start, end);
  const themes = [...themeSource.matchAll(/id: "([^"]+)"[^\n]*mine: "(#[0-9a-fA-F]{6})", mineText: "(#[0-9a-fA-F]{6})", theirs: "(#[0-9a-fA-F]{6})", theirsText: "(#[0-9a-fA-F]{6})"/g)];
  assert.equal(themes.length, 9, "all nine themes define explicit incoming and outgoing text colors");
  for (const [, name, mineBackground, mineForeground, theirBackground, theirForeground] of themes) {
    assert.ok(contrastRatio(mineBackground, mineForeground) >= 4.5, name + " sent-message text must meet WCAG AA");
    assert.ok(contrastRatio(theirBackground, theirForeground) >= 4.5, name + " received-message text must meet WCAG AA");
  }
  assert.match(messages, /"--chat-mine-text":activeTheme\.mineText/);
  assert.match(messages, /"--chat-theirs-text":activeTheme\.theirsText/);
  assert.match(css, /\.chat-bubble \{ color: var\(--chat-theirs-text/);
  assert.match(css, /\.chat-bubble\.mine \{ color: var\(--chat-mine-text/);
  assert.match(css, /\.chat-bubble p,[\s\S]*?\.chat-read-status \{ color: inherit; \}/);
  assert.match(css, /\.chat-panel\[data-chat-theme="dark"\] \.chat-bubble p,[\s\S]*?\.chat-panel\[data-chat-theme="dark"\] \.chat-bubble time \{ color: #f3f6f8/);
});

test("all chat theme names and global theme controls are translated in Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  for (const key of ["GoMarket Teal", "Ocean Blue", "Lavender", "Rose", "GoMarket Orange", "Forest Green", "GoMarket Navy", "Midnight", "Classic", "Default theme", "Default chat theme", "Default theme for all chats"]) {
    assert.ok(translations.includes(JSON.stringify(key)), key + " translation key exists");
  }
  assert.match(translations, /"GoMarket Teal": "GoMarket ფირუზისფერი"/);
  assert.match(translations, /"GoMarket Teal": "Бирюзовый GoMarket"/);
  assert.match(translations, /"Default theme for all chats": "ნაგულისხმევი თემა ყველა ჩატისთვის"/);
  assert.match(translations, /"Default theme for all chats": "Тема по умолчанию для всех чатов"/);
});
