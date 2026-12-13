import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export function useActionMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  const close = () => setOpen(false);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || !open) return;
    close();
    trigger.current?.focus();
  }

  return {
    open, close, panelId,
    rootProps: { ref: root, onKeyDown },
    triggerProps: {
      ref: trigger,
      "aria-controls": panelId,
      "aria-expanded": open,
      onClick: () => setOpen((previous) => !previous),
    },
  };
}
