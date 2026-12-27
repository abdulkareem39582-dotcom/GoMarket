import { useEffect } from "react";

export const DIALOG_FOCUSABLE_SELECTOR = 'a[href], area[href], button, input, select, textarea, details > summary, iframe, audio[controls], video[controls], object[usemap], embed, [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

export function isFocusableDialogElement(element) {
  return element.tabIndex >= 0
    && !element.matches(":disabled")
    && !element.closest('[hidden], [aria-hidden="true"], [inert]')
    && element.getClientRects().length > 0
    && window.getComputedStyle(element).visibility !== "hidden";
}

export function restoreDialogFocus(previousActiveElement) {
  const canRestoreFocus = previousActiveElement?.isConnected
    && previousActiveElement !== document.body
    && previousActiveElement !== document.documentElement
    && !previousActiveElement.matches?.(":disabled")
    && !previousActiveElement.closest?.('[hidden], [aria-hidden="true"], [inert]')
    && previousActiveElement.getClientRects?.().length > 0
    && window.getComputedStyle(previousActiveElement).visibility === "visible";
  if (!canRestoreFocus) return false;
  previousActiveElement.focus({ preventScroll: true });
  return true;
}

export function useDialogFocus(dialogRef, enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const previousActiveElement = document.activeElement;
    const getFocusable = () => [...dialog.querySelectorAll(DIALOG_FOCUSABLE_SELECTOR)]
      .filter(isFocusableDialogElement);
    const focusFirst = () => {
      const first = getFocusable()[0];
      (first || dialog).focus();
    };

    focusFirst();
    const handleKeyDown = event => {
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === dialog || document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleFocusIn = event => {
      if (!dialog.contains(event.target)) focusFirst();
    };

    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("focusin", handleFocusIn, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("focusin", handleFocusIn, true);
      restoreDialogFocus(previousActiveElement);
    };
  }, [dialogRef, enabled]);
}
