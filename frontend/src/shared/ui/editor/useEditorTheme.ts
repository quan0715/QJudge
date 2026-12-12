import { useSyncExternalStore } from "react";

// Monaco shares one theme across all editors in this document, including read-only previews.
const key = "qjudge.editor.theme";
type EditorTheme = "light" | "dark";
export const editorFontFamily = "'JetBrains Mono NL', 'SF Mono', 'Menlo', 'Consolas', monospace";
export const editorColors = {
  // Monaco uses an off-white background for the built-in vs theme.
  light: { background: "#FFFFFE", color: "#000000", caretColor: "#000000" },
  dark: { background: "#0D1117", color: "#E6EDF3", caretColor: "#58A6FF" },
};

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
