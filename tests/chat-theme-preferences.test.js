import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("deferred theme preference storage remains account-scoped for a future re-enable", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const themeStorageKey = user\?\.id \|\| "guest"/);
  assert.match(messages, /gomarket-chat-theme:\$\{themeStorageKey\}/);
  assert.match(messages, /gomarket-chat-themes:\$\{themeStorageKey\}/);
  assert.match(messages, /chat_theme: nextGlobal/);
  assert.match(messages, /chat_themes_by_id: Object\.fromEntries/);
  assert.match(messages, /if \(!CHAT_THEMES_ENABLED\) return;/);
});

test("disabled chat themes default to GoMarket teal and hide customization controls", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const activeThemeId = CHAT_THEMES_ENABLED \? \(chatThemes\[selectedId\] \|\| globalTheme\) : "teal"/);
  assert.match(messages, /const next = \{ \.\.\.chatThemes, \[selectedId\]: themeId \}/);
  assert.match(messages, /function resetSelectedChatTheme\(\)/);
  assert.match(messages, /if \(!CHAT_THEMES_ENABLED \|\| !validThemeIds\.has\(themeId\)\) return/);
  assert.match(messages, /CHAT_THEMES_ENABLED && showThemePicker/);
  assert.match(messages, /setChatThemes\(\{\}\)/);
});

test("disabled theme customization skips saved-preference loading and resets to the default", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /if \(!CHAT_THEMES_ENABLED\) \{\s*setGlobalTheme\("teal"\);\s*setChatThemes\(\{\}\);\s*return;/);
  assert.match(messages, /const cachedGlobal = localStorage\.getItem\(\`gomarket-chat-theme:\$\{themeStorageKey\}\`\)/);
  assert.match(messages, /const cachedByChat = JSON\.parse\(localStorage\.getItem\(\`gomarket-chat-themes:\$\{themeStorageKey\}\`/);
  assert.match(messages, /setGlobalTheme\(validThemeIds\.has\(savedGlobal\) \? savedGlobal : deviceGlobal\)/);
  assert.match(messages, /\}, \[user\?\.id\]\)/);
});
