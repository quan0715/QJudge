import { useState, useLayoutEffect, useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Theme, usePrefix } from "@carbon/react";
import { type ThemeType, type ThemePreference, ThemeContext } from "./ThemeContext";

const THEME_PREFERENCE_KEY = "themePreference";

/** Matches Carbon layer background for browser chrome (theme-color) on mobile. */
function themeChromeColor(t: ThemeType): string {
  if (t === "g100" || t === "g90") return "#161616";
  return "#ffffff";
}

const getSystemTheme = (): ThemeType => {
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "g100"
      : "white";
  }
  return "g100";
};

function subscribeSystemTheme(onChange: () => void) {
  const query = window.matchMedia?.("(prefers-color-scheme: dark)");
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const noSubscription = () => () => {};

const getInitialPreference = (): ThemePreference => {
  try {
    const saved = localStorage.getItem(THEME_PREFERENCE_KEY);
    if (saved === "dark" || saved === "light" || saved === "system") return saved;
    const legacy = localStorage.getItem("theme");
    if (legacy) return legacy === "g100" || legacy === "g90" ? "dark" : "light";
  } catch {
    // Restricted storage still allows a session-only preference.
  }
  return "system";
};

const THEMES: ThemeType[] = ["white", "g10", "g90", "g100"];

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [preference, setPreference] = useState<ThemePreference>(getInitialPreference);
  const systemTheme = useSyncExternalStore(
    preference === "system" ? subscribeSystemTheme : noSubscription, getSystemTheme, getSystemTheme,
  );
  const theme = preference === "system" ? systemTheme : preference === "dark" ? "g100" : "white";
  const prefix = usePrefix();

  useEffect(() => {
    try {
      if (preference === "system" && !localStorage.getItem(THEME_PREFERENCE_KEY) && !localStorage.getItem("theme")) return;
      localStorage.setItem(THEME_PREFERENCE_KEY, preference);
      localStorage.removeItem("theme");
    } catch {
      // Keep the choice in memory when the browser denies writes.
    }
  }, [preference]);

  // Sync the shared theme + root background + theme-color (iOS Safari / Android Chrome).
  // Carbon's zone class on <html> defines the theme tokens for html, body and
  // anything portaled outside the <Theme> subtree.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme === "g100" || theme === "g90" ? "dark" : "light";
    root.classList.remove(...THEMES.map((zone) => `${prefix}--${zone}`));
    root.classList.add(`${prefix}--${theme}`);
    const bg = themeChromeColor(theme);
    root.style.backgroundColor = bg;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", bg);
  }, [prefix, theme]);

  return (
    <ThemeContext.Provider value={{ theme, preference, setPreference }}>
      <Theme theme={theme}>
        {children}
        <div id="modal-portal-root" />
      </Theme>
    </ThemeContext.Provider>
  );
};
