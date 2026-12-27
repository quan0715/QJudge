import { useSyncExternalStore } from "react";

// Editing and read-only previews follow this preference independently of the site theme.
const key = "qjudge.editor.theme";
type EditorTheme = "light" | "dark";
export const editorFontFamily = "'JetBrains Mono NL', 'SF Mono', 'Menlo', 'Consolas', monospace";

// Match Monaco’s built-in vs theme without loading the editor in previews.
export const editorBackground = { light: "#FFFFFE", dark: "#0D1117" };

const listeners = new Set<() => void>();

function readTheme(): EditorTheme {
  try {
    return window.localStorage.getItem(key) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

let current = readTheme();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setEditorTheme(theme: EditorTheme) {
  current = theme;
  try {
    window.localStorage.setItem(key, theme);
  } catch {
    // Keep the selection for this session when storage is unavailable.
  }
  listeners.forEach(listener => listener());
}

export function useEditorTheme() {
  const editorTheme = useSyncExternalStore(subscribe, () => current, () => "light" as const);
  return { editorTheme, setEditorTheme };
}
