import { useCallback, useState } from "react";

const STORAGE_KEY = "edu_ai_panel_width";

export const DOCKED_PANEL_WIDTH = { min: 320, max: 640, default: 420 } as const;

function readStoredWidth(key: string): number {
  try {
    const stored = Number(localStorage.getItem(key));
    if (stored >= DOCKED_PANEL_WIDTH.min && stored <= DOCKED_PANEL_WIDTH.max) return stored;
  } catch { /* storage may be disabled */ }
  return DOCKED_PANEL_WIDTH.default;
}

/** A docked panel's card width, kept across visits; each panel passes its own key so widths do not mix. */
export function useDockedPanelWidth(key: string = STORAGE_KEY) {
  const [width, setWidth] = useState(() => readStoredWidth(key));
  const changeWidth = useCallback((next: number) => {
    setWidth(next);
    try { localStorage.setItem(key, String(next)); } catch { /* storage may be disabled */ }
  }, [key]);
  return [width, changeWidth] as const;
}
