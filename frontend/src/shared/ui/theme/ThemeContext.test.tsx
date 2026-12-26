import { act, renderHook } from "@testing-library/react";
import { afterEach, vi, beforeEach, describe, expect, it } from "vitest";

import { useTheme } from "./ThemeContext";
import { ThemeProvider } from "./ThemeProvider";

// Carbon's default class prefix, as returned by usePrefix().
const zone = (theme: string) => `${"cds"}--${theme}`;

describe("ThemeProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(localStorage.getItem).mockReset();
    vi.mocked(localStorage.setItem).mockReset();
    vi.mocked(localStorage.removeItem).mockReset();
  });

  it("keeps legacy dark mode when storage is read-only", () => {
    vi.mocked(localStorage.getItem).mockImplementation((key) => key === "theme" ? "g90" : null);
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new Error("denied"); });
    const { result } = renderHook(() => useTheme(), { wrapper: ThemeProvider });
    expect(result.current.theme).toBe("g100");
    act(() => result.current.setPreference("light"));
    expect(result.current.theme).toBe("white");
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  it("supports session-only changes with blocked storage", () => {
    vi.mocked(localStorage.getItem).mockImplementation(() => { throw new Error("denied"); });
    const { result } = renderHook(() => useTheme(), { wrapper: ThemeProvider });
    expect(result.current.preference).toBe("system");
    act(() => result.current.setPreference("dark"));
    expect(result.current.theme).toBe("g100");
  });

  beforeEach(() => {
    document.documentElement.className = "";
  });

  it("puts the active Carbon zone class on <html> and swaps it on theme change", () => {
    const { result } = renderHook(() => useTheme(), { wrapper: ThemeProvider });
    const root = document.documentElement;

    act(() => result.current.setPreference("dark"));

    expect(root).toHaveAttribute("data-theme", "dark");
    expect(root).toHaveClass(zone("g100"));

    act(() => result.current.setPreference("light"));

    expect(root).toHaveAttribute("data-theme", "light");
    expect(root).toHaveClass(zone("white"));
    expect(root).not.toHaveClass(zone("g100"));
  });
});
