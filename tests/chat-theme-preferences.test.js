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


test("chat theme preference writes are serialized and guarded against account switches", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const themeSaveQueueRef = useRef\(Promise\.resolve\(\)\)/);
  assert.match(messages, /themeSaveQueueRef\.current = themeSaveQueueRef\.current\.catch\(\(\) => \{\}\)\.then\(async \(\) =>/);
  assert.match(messages, /supabase\.auth\.getUser\(\)/);
  assert.match(messages, /currentUser\.id !== user\.id/);
  assert.match(messages, /\.\.\.\(currentUser\.user_metadata \|\| \{\}\)/);
});

test("all chat theme message bubbles meet WCAG AA contrast for normal text", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const themes = [...messages.matchAll(/\{ id: "([^"]+)", label: t\("[^"]+"\), bg: "([^"]+)", mine: "([^"]+)", theirs: "([^"]+)", mineText: "([^"]+)", theirsText: "([^"]+)" \}/g)];
  assert.equal(themes.length, 9, "all nine themes must define explicit text colors");
  const luminance = (hex) => {
    const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
  };
  const ratio = (a, b) => {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  for (const theme of themes) {
    assert.ok(ratio(theme[5], theme[3]) >= 4.5, theme[1] + " outgoing bubble contrast");
    assert.ok(ratio(theme[6], theme[4]) >= 4.5, theme[1] + " incoming bubble contrast");
  }
});

test("default teal theme and dark/mobile chat styling remain available", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(messages, /return validThemeIds\.has\(cached\) \? cached : "teal"/);
  assert.match(messages, /"--chat-mine-text":activeTheme\.mineText/);
  assert.match(css, /\.chat-bubble p, \.chat-bubble time, \.chat-read-status \{ color: inherit; \}/);
  assert.match(css, /data-chat-theme="dark" \.chat-bubble/);
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*?\.chat-theme-button/);
});
