import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

export function useDialogFocus(open, dialogRef) {
  const previousActiveElementRef = useRef(null);

  useEffect(() => {
    const dialog = open ? dialogRef?.current : null;
    if (!dialog) return undefined;

    previousActiveElementRef.current = document.activeElement;

    const getFocusable = () => Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR))
      .filter(element => !element.hidden && element.getAttribute("aria-hidden") !== "true");

    const initialTarget = dialog.querySelector("[autofocus]") || getFocusable()[0] || dialog;
    initialTarget.focus({ preventScroll: true });

    function handleDialogKeyDown(event) {
      if (event.key !== "Tab") return;

      const openDialogs = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'));
      const topmostDialog = openDialogs[openDialogs.length - 1];
      if (topmostDialog !== dialog) return;

      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleDialogKeyDown, true);
      const previousActiveElement = previousActiveElementRef.current;
      if (previousActiveElement?.isConnected) previousActiveElement.focus();
      previousActiveElementRef.current = null;
    };
  }, [open, dialogRef]);
}
