import { useEffect } from "react";

// The student drawer is a dialog too, but it leaves the page usable, so it carries none of these.
const MODAL = "[role='alertdialog'], [role='dialog'][data-state], [aria-modal='true']";

/** Cmd+K or Ctrl+K anywhere in the workspace, except inside a dialog that must be answered first. */
export function useSpotlightShortcut(onOpen: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.isComposing || event.key.toLowerCase() !== "k") return;
      if (event.target instanceof Element && event.target.closest(MODAL)) return;
      event.preventDefault();
      event.stopPropagation();
      onOpen();
    };
    // Captured before the edit guard and the code editor, which would take the keys as an edit or a chord.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onOpen]);
}
