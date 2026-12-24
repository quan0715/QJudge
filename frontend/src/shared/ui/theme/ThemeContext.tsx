import { createContext, useContext, useState, useLayoutEffect, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import { Theme, usePrefix } from "@carbon/react";

type ThemeType = "white" | "g100" | "g90" | "g10";
type ThemePreference = "light" | "dark" | "system";

interface ThemeContextType {
  theme: ThemeType;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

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

const preferenceToTheme = (pref: ThemePreference): ThemeType => {
  if (pref === "system") return getSystemTheme();
  return pref === "dark" ? "g100" : "white";
};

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
  const [preference, setPreferenceState] = useState<ThemePreference>(getInitialPreference);
  const [theme, setThemeState] = useState<ThemeType>(() => preferenceToTheme(preference));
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

  // Single system theme listener — only active when preference === "system"
  useEffect(() => {
    if (preference !== "system") return;

    // Apply current system theme immediately
    setThemeState(getSystemTheme());

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => {
      setThemeState(e.matches ? "g100" : "white");
    };
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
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

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    if (pref !== "system") {
      setThemeState(pref === "dark" ? "g100" : "white");
    }
    // system case is handled by the useEffect above
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, preference, setPreference }}>
      <Theme theme={theme}>
        {children}
        <div id="modal-portal-root" />
      </Theme>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
