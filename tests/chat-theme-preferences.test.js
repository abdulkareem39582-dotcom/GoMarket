import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sourcePromise = readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("chat theme picker offers multiple distinct palettes including a dark option", async () => {
  const source = await sourcePromise;
  const themeBlock = source.slice(source.indexOf("const themeOptions = ["), source.indexOf("];", source.indexOf("const themeOptions = [")) + 2);
  for (const id of ["teal", "blue", "purple", "rose", "orange", "green", "navy", "dark", "classic"]) {
    assert.match(themeBlock, new RegExp('id: "' + id + '"'));
  }
});

test("a personal theme overrides the global theme only for the selected conversation", async () => {
  const source = await sourcePromise;
  assert.match(source, /const activeThemeId = chatThemes\[selectedId\] \|\| globalTheme/);
  assert.match(source, /const next = \{ \.\.\.chatThemes, \[selectedId\]: themeId \}/);
  assert.match(source, /delete next\[selectedId\]/);
});

test("global theme picker applies the default theme to all chats and clears overrides", async () => {
  const source = await sourcePromise;
  assert.match(source, /chooseChatTheme\(theme\.id,true\)/);
  assert.match(source, /setChatThemes\(\{\}\)/);
  assert.match(source, /Apply this theme to all chats/);
});

test("theme preferences persist locally and synchronize to the signed-in account", async () => {
  const source = await sourcePromise;
  assert.match(source, /localStorage\.setItem\("gomarket-chat-theme", nextGlobal\)/);
  assert.match(source, /localStorage\.setItem\("gomarket-chat-themes", JSON\.stringify\(nextByChat\)\)/);
  assert.match(source, /supabase\.auth\.updateUser\(/);
  assert.match(source, /chat_themes_by_id: Object\.fromEntries\(Object\.entries\(nextByChat\)\.slice\(-30\)\)/);
});

test("theme preference writes are serialized and merge into the latest auth metadata", async () => {
  const source = await sourcePromise;
  assert.match(source, /themeSaveQueueRef\.current = themeSaveQueueRef\.current\.catch\(\(\) => \{\}\)\.then\(async \(\) =>/);
  assert.match(source, /supabase\.auth\.getUser\(\)/);
  assert.match(source, /\.\.\.\(currentUser\.user_metadata \|\| \{\}\)/);
  assert.match(source, /await themeSaveQueueRef\.current/);
});

test("theme preferences loaded from account metadata are restricted to supported themes", async () => {
  const source = await sourcePromise;
  assert.match(source, /\.filter\(\(\[, themeId\]\) => validThemeIds\.has\(themeId\)\)/);
  assert.match(source, /\.slice\(-30\)/);
});

test("selected conversation theme controls the chat panel, wallpaper, and message bubbles", async () => {
  const source = await sourcePromise;
  assert.match(source, /data-chat-theme=\{activeTheme\.id\}/);
  assert.match(source, /"--chat-wallpaper":activeTheme\.bg/);
  assert.match(source, /"--chat-mine":activeTheme\.mine/);
  assert.match(source, /"--chat-theirs":activeTheme\.theirs/);
});
