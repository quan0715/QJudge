import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DOCKED_PANEL_WIDTH, useDockedPanelWidth } from "./useDockedPanelWidth";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key: string) => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key: string, value: string) => void store.set(key, String(value)));
});

it("starts at the default width and remembers the last one", () => {
  const first = renderHook(() => useDockedPanelWidth());
  expect(first.result.current[0]).toBe(DOCKED_PANEL_WIDTH.default);
  act(() => first.result.current[1](512));
  expect(first.result.current[0]).toBe(512);
  first.unmount();

  const second = renderHook(() => useDockedPanelWidth());
  expect(second.result.current[0]).toBe(512);
});

it("ignores a stored width outside the allowed range", () => {
  store.set("edu_ai_panel_width", "9000");
  const { result } = renderHook(() => useDockedPanelWidth());
  expect(result.current[0]).toBe(DOCKED_PANEL_WIDTH.default);
});
