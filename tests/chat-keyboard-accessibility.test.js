import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat dialog traps keyboard focus and restores focus when closed", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const dialogRef = useRef\(null\)/);
  assert.match(messages, /ref=\{dialogRef\} tabIndex=\{-1\} className="messages-window" role="dialog" aria-modal="true"/);
  assert.match(messages, /dialogRef\.current\?\.focus\(\)/);
  assert.match(messages, /document\.addEventListener\("keydown", handleDialogKeyDown\)/);
  assert.match(messages, /document\.removeEventListener\("keydown", handleDialogKeyDown\)/);
  assert.match(messages, /previousActiveElement\?\.isConnected\) previousActiveElement\.focus\(\)/);
  assert.match(messages, /const focusable = \[\.\.\.dialog\.querySelectorAll/);
  assert.match(messages, /event\.shiftKey && \(document\.activeElement === first/);
  assert.match(messages, /!event\.shiftKey && \(document\.activeElement === last/);
});

test("Escape closes the topmost chat panel before closing the inbox", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("const handleDialogKeyDown = event =>");
  const end = messages.indexOf('document.addEventListener("keydown", handleDialogKeyDown)', start);
  const handler = messages.slice(start, end);
  assert.ok(handler.indexOf("if (state.previewImage)") < handler.indexOf("else if (state.showEmojiPicker)"));
  assert.ok(handler.indexOf("else if (state.showEmojiPicker)") < handler.indexOf("else if (state.showChatMenu)"));
  assert.match(handler, /else state\.onClose\?\.\(\)/);
});

test("chat search and attachment controls have accessible names", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="conversation-search" aria-label=\{t\("Search conversations"\)\}/);
  assert.match(messages, /type="file" aria-label=\{t\("Attach photo"\)\}/);
  assert.match(messages, /aria-label=\{t\("Close messages"\)\}/);
});

test("chat messages and selectable controls expose screen-reader state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="chat-messages" ref=\{chatMessagesRef\} role="log" aria-label=\{t\("Chat messages"\)\} aria-live="polite" aria-relevant="additions text"/);
  assert.match(messages, /aria-pressed=\{!unreadOnly\}/);
  assert.match(messages, /aria-pressed=\{unreadOnly\}/);
  assert.match(messages, /aria-label=\{t\("React"\)\+"\: "\+emoji\} aria-pressed=/);
});
