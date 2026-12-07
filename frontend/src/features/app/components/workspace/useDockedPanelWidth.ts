import { useCallback, useState } from "react";

const STORAGE_KEY = "edu_ai_panel_width";

export const DOCKED_PANEL_WIDTH = { min: 320, max: 640, default: 420 } as const;

function readStoredWidth(): number {
  try {
    const stored = Number(localStorage.getItem(STORAGE_KEY));
    if (stored >= DOCKED_PANEL_WIDTH.min && stored <= DOCKED_PANEL_WIDTH.max) return stored;
  } catch { /* storage may be disabled */ }
  return DOCKED_PANEL_WIDTH.default;
}

/** The docked AI panel's card width, kept across visits. */
export function useDockedPanelWidth() {
  const [width, setWidth] = useState(readStoredWidth);
  const changeWidth = useCallback((next: number) => {
    setWidth(next);
    try { localStorage.setItem(STORAGE_KEY, String(next)); } catch { /* storage may be disabled */ }
  }, []);
  return [width, changeWidth] as const;
}
