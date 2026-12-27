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
  assert.match(messages, /document\.addEventListener\("focusin", handleDialogFocusIn, true\)/);
  assert.match(messages, /document\.removeEventListener\("focusin", handleDialogFocusIn, true\)/);
  assert.match(messages, /if \(dialog && !dialog\.contains\(event\.target\)\) dialog\.focus\(\)/);
  assert.match(messages, /restoreDialogFocus\(previousActiveElement\)/);
  assert.ok(messages.includes("DIALOG_FOCUSABLE_SELECTOR, isFocusableDialogElement, restoreDialogFocus"));
  assert.equal(messages.split("querySelectorAll(DIALOG_FOCUSABLE_SELECTOR)").length - 1, 2);
  assert.equal(messages.split(".filter(isFocusableDialogElement)").length - 1, 2);
  assert.ok(messages.includes("document.activeElement === dialog || document.activeElement === first"));
  assert.ok(messages.includes("document.activeElement === lightbox || document.activeElement === first"));
  assert.ok(messages.includes("document.activeElement === last || !dialog.contains(document.activeElement)"));
  assert.ok(messages.includes("document.activeElement === last || !lightbox.contains(document.activeElement)"));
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
  assert.match(messages, /type="search" className="conversation-search" aria-label=\{t\("Search conversations"\)\}/);
  assert.match(messages, /type="file" aria-label=\{t\("Attach photo"\)\}/);
  assert.match(messages, /aria-label=\{t\("Close messages"\)\}/);
});

test("chat messages and selectable controls expose screen-reader state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="chat-messages" ref=\{chatMessagesRef\} role="log" aria-label=\{t\("Chat messages"\)\} aria-live="polite" aria-relevant="additions text"/);
  assert.match(messages, /aria-pressed=\{!showHiddenConversations&&!unreadOnly\}/);
  assert.match(messages, /aria-pressed=\{!showHiddenConversations&&unreadOnly\}/);
  assert.match(messages, /aria-label=\{t\("React"\)\+"\: "\+emoji\} aria-pressed=/);
});

test("new accessible chat labels are translated in Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(translations, /EN: \{\"Close messages\":\"Close messages\"/);
  assert.match(translations, /KA: \{\"Close messages\":\"შეტყობინებების დახურვა\"/);
  assert.match(translations, /KA: \{[^}]*\"Search conversations\":\"საუბრის ძიება\"/);
  assert.match(translations, /KA: \{[^}]*\"Chat messages\":\"ჩატის შეტყობინებები\"/);
  assert.match(translations, /RU: \{\"Close messages\":\"Закрыть сообщения\"/);
  assert.match(translations, /RU: \{[^}]*\"Search conversations\":\"Поиск переписок\"/);
  assert.match(translations, /RU: \{[^}]*\"Chat messages\":\"Сообщения чата\"/);
});

test("mobile chat search and message composer expose suitable keyboard hints", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /type="search" className="conversation-search"/);
  assert.match(messages, /aria-current=\{selectedId===c\.id\?"true":undefined\}/);
  assert.match(messages, /maxLength=\{4000\} enterKeyHint="send" autoCapitalize="sentences"/);
});

test("chat disclosure and sticker controls announce expanded and selected state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="contact-details-toggle" aria-expanded=\{showContactDetails\}/);
  assert.match(messages, /aria-expanded=\{showContactEditor\} onClick=\{\(\)=>\{setShowContactEditor/);
  assert.match(messages, /key=\{pack\} type="button" className=\{activeStickerPack===pack\?"active":""\} aria-pressed=\{activeStickerPack===pack\}/);
});

test("Escape discards unsent attachments and closes the contact editor before the inbox", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("const handleDialogKeyDown = event =>");
  const end = messages.indexOf('document.addEventListener("keydown", handleDialogKeyDown)', start);
  const handler = messages.slice(start, end);
  assert.ok(handler.indexOf("else if (state.voicePreview) state.discardVoiceMessage()") < handler.indexOf("else if (state.photo) state.setPhoto(null)"));
  assert.ok(handler.indexOf("else if (state.photo) state.setPhoto(null)") < handler.indexOf("else if (state.showContactEditor) state.setShowContactEditor(false)"));
  assert.ok(handler.indexOf("else if (state.showContactEditor) state.setShowContactEditor(false)") < handler.indexOf("else state.onClose?.()"));
  assert.match(handler, /event\.preventDefault\(\)/);
});

test("voice recording toggle exposes its active recording state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className=\{recording\?"voice-record-button recording":"voice-record-button"\}[^>]*aria-pressed=\{recording\}/);
  assert.match(messages, /aria-label=\{recording\?t\("Stop recording"\):t\("Record voice message"\)\}/);
});


test("hidden conversation filter exposes accessible selected state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /aria-pressed=\{showHiddenConversations\}/);
  assert.match(messages, /t\("Hidden"\)/);
  assert.match(messages, /t\("Click to restore"\)/);
});


test("hidden inbox controls are translated in Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(translations, /KA: \{[^}]*"Hide conversation":"საუბრის დამალვა"/);
  assert.match(translations, /KA: \{[^}]*"Hidden":"დამალული"/);
  assert.match(translations, /RU: \{[^}]*"Hide conversation":"Скрыть переписку"/);
  assert.match(translations, /RU: \{[^}]*"Hidden":"Скрытые"/);
});


test("chat photo lightbox traps focus and restores it when dismissed", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(messages.includes("const imageLightboxRef = useRef(null)"));
  assert.ok(messages.includes('ref={imageLightboxRef} tabIndex={-1} className="chat-image-lightbox" role="dialog" aria-modal="true" aria-label={t("Shared photo preview")}'));
  assert.ok(messages.includes('document.addEventListener("keydown", handleKeyDown, true)'));
  assert.ok(messages.includes('document.removeEventListener("keydown", handleKeyDown, true)'));
  assert.ok(messages.includes('document.addEventListener("focusin", handleFocusIn, true)'));
  assert.ok(messages.includes('document.removeEventListener("focusin", handleFocusIn, true)'));
  assert.ok(messages.includes("restoreDialogFocus(previousActiveElement)"));
  assert.ok(messages.includes("if (state.previewImage) return"));
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.ok(translations.includes('"Shared photo preview":"გაზიარებული ფოტოს წინასწარი ნახვა"'));
  assert.ok(translations.includes('"Shared photo preview":"Предпросмотр общего фото"'));
});

test("chat focus traps skip controls inside hidden or inert subtrees", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  assert.ok(messages.includes("isFocusableDialogElement"));
  assert.ok(messages.includes(".filter(isFocusableDialogElement)"));
  assert.ok(hook.includes('element.matches(":disabled")'));
  assert.ok(hook.includes('window.getComputedStyle(element).visibility !== "hidden"'));
  assert.ok(hook.includes("[hidden]"));
});


test("chat dialog and photo lightbox use shared safe focus restoration", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(messages.includes('import { DIALOG_FOCUSABLE_SELECTOR, isFocusableDialogElement, restoreDialogFocus } from "./lib/use-dialog-focus"'));
  assert.equal(messages.split("restoreDialogFocus(previousActiveElement)").length - 1, 2);
});
