import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("main navigation has a skip link, main landmark, named search regions and visible focus", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(app.includes('className="skip-to-content" href="#main-content"'));
  assert.ok(app.includes('<main id="main-content" tabIndex={-1}>'));
  assert.ok(app.includes('role="search" aria-label={ui("Quick search")}'));
  assert.ok(app.includes('role="search" aria-label={ui("Search listings")}'));
  assert.ok(css.includes(".skip-to-content:focus-visible"));
  assert.ok(css.includes(":where(a,button,input,select,textarea,[tabindex]):focus-visible"));
  assert.ok(html.includes("<title>GoMarket"));
});

test("modal focus hook traps Tab and restores focus when dialogs close", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  assert.ok(hook.includes('event.key !== "Tab"'));
  assert.ok(hook.includes('document.addEventListener("keydown", handleKeyDown, true)'));
  assert.ok(hook.includes('document.removeEventListener("keydown", handleKeyDown, true)'));
  assert.ok(hook.includes('document.addEventListener("focusin", handleFocusIn, true)'));
  assert.ok(hook.includes('document.removeEventListener("focusin", handleFocusIn, true)'));
  assert.ok(hook.includes("if (!dialog.contains(event.target)) focusFirst()"));
  assert.ok(hook.includes("event.shiftKey"));
  assert.ok(hook.includes("last.focus()"));
  assert.ok(hook.includes("first.focus()"));
  assert.ok(hook.includes("restoreDialogFocus(previousActiveElement)"));
});

test("main and secondary dialogs have focus management and accessible names", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const name of ["authDialogRef", "myAdsDialogRef", "formDialogRef", "listingDialogRef", "photoViewerDialogRef", "helpDialogRef"]) {
    assert.ok(app.includes(name));
  }
  assert.ok(app.includes('ref={helpDialogRef} tabIndex={-1} className="modal help-center-modal" role="dialog" aria-modal="true"'));
  assert.ok(app.includes('aria-labelledby="detail-modal-title"'));
  for (const path of ["SellerProfile.jsx", "AdminDashboard.jsx", "SupportCenter.jsx", "ReportListing.jsx"]) {
    const source = await readFile(new URL("../src/" + path, import.meta.url), "utf8");
    assert.ok(source.includes("useDialogFocus"));
    assert.ok(source.includes("ref={dialogRef}"));
    assert.ok(source.includes('role="dialog" aria-modal="true"'));
  }
});

test("Escape closes the topmost app dialog while Messages manages its own overlays", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(app.includes('if (event.key !== "Escape")'));
  assert.ok(app.includes("if (showMessages) return"));
  assert.ok(app.includes("else if (showForm)"));
  assert.ok(messages.includes('if (event.key === "Escape")'));
  assert.ok(messages.includes("document.addEventListener(\"keydown\", handleDialogKeyDown)"));
});

test("dialog focus skips controls inside hidden or inert subtrees", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  assert.ok(hook.includes("element.closest"));
  assert.ok(hook.includes("[inert]"));
  assert.ok(hook.includes(":disabled"));
  assert.ok(hook.includes("window.getComputedStyle(element).visibility !== \"hidden\""));
  assert.ok(hook.includes("[hidden]"));
});


test("full-screen listing photo position is announced to screen readers", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /className="photo-viewer-count"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*role="status"/);
});


test("photo viewer arrow navigation prevents page scrolling", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(showPhotoViewer && \(event\.key === "ArrowRight" \|\| event\.key === "ArrowLeft"\)\) \{\s*event\.preventDefault\(\);\s*changeListingPhoto\(event\.key === "ArrowRight" \? 1 : -1\);/);
});


test("photo viewer swipe ignores multi-touch and cancelled gestures", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.ok(app.includes("const photoTouchStartX = useRef(null);"));
  assert.ok(app.includes("event.touches.length === 1 ? event.touches[0].clientX : null"));
  assert.ok(app.includes("event.changedTouches.length === 1 ? event.changedTouches[0].clientX : null"));
  assert.ok(app.includes("onTouchCancel={() => { photoTouchStartX.current = null; }}"));
  assert.ok(app.includes("if (startX === null || endX === null) return;"));
});


test("dialog focus traps include editable content controls", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(hook.includes('[contenteditable]:not([contenteditable="false"])'));
  assert.ok(messages.includes("DIALOG_FOCUSABLE_SELECTOR, isFocusableDialogElement"));
  assert.ok(messages.includes(".filter(isFocusableDialogElement)"));
});


test("shift-tab from a dialog container wraps to its last focusable control", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(hook.includes("document.activeElement === dialog || document.activeElement === first"));
  assert.ok(messages.includes("document.activeElement === lightbox || document.activeElement === first"));
});


test("shared dialog focus trap includes native interactive elements", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  for (const selector of ["area[href]", "details > summary", "iframe", "audio[controls]", "video[controls]"]) {
    assert.ok(hook.includes(selector), `missing focusable selector: ${selector}`);
  }
});


test("dialog focus traps exclude controls removed from sequential keyboard navigation", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(hook.includes("element.tabIndex >= 0"));
  assert.ok(messages.includes(".filter(isFocusableDialogElement)"));
  assert.ok(messages.includes("isFocusableDialogElement"));
});


test("Shift+Tab from the Messages dialog container wraps to its last focusable control", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(messages.includes("document.activeElement === dialog || document.activeElement === first"));
});


test("Messages dialog and photo lightbox share the complete dialog focus selector", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(hook.includes("export const DIALOG_FOCUSABLE_SELECTOR"));
  assert.equal(messages.split("querySelectorAll(DIALOG_FOCUSABLE_SELECTOR)").length - 1, 2);
  assert.ok(messages.includes('import { DIALOG_FOCUSABLE_SELECTOR, isFocusableDialogElement, restoreDialogFocus } from "./lib/use-dialog-focus"'));
  for (const selector of ["a[href]", "input", "textarea", "select", "area[href]", "details > summary", "iframe", "audio[controls]", "video[controls]"]) {
    assert.ok(hook.includes(selector), `shared focus selector is missing ${selector}`);
  }
});


test("dialog focus restoration skips disconnected, hidden, disabled, or non-visible prior targets", async () => {
  const source = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  assert.ok(source.includes("previousActiveElement?.isConnected"));
  assert.ok(source.includes("previousActiveElement !== document.body"));
  assert.ok(source.includes('previousActiveElement.matches?.(":disabled")'));
  assert.ok(source.includes("previousActiveElement.closest?.('[hidden], [aria-hidden=\"true\"], [inert]')"));
  assert.ok(source.includes("previousActiveElement.getClientRects?.().length > 0"));
  assert.ok(source.includes("window.getComputedStyle(previousActiveElement).visibility === \"visible\""));
  assert.ok(source.includes("previousActiveElement.focus({ preventScroll: true })"));
  assert.ok(source.includes("export function restoreDialogFocus(previousActiveElement)"));
});


test("shared dialog focus eligibility is used by the hook and chat overlays", async () => {
  const hook = await readFile(new URL("../src/lib/use-dialog-focus.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(hook.includes("export function isFocusableDialogElement(element)"));
  assert.ok(hook.includes(".filter(isFocusableDialogElement)"));
  assert.equal(messages.split(".filter(isFocusableDialogElement)").length - 1, 2);
  assert.ok(messages.includes("isFocusableDialogElement, restoreDialogFocus"));
});
