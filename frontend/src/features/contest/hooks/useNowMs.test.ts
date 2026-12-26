import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useNowMs } from "./useNowMs";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps each display cadence, resyncs on return and stops after unmount", () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const visibility = vi.spyOn(document, "visibilityState", "get");
  const { result, rerender, unmount } = renderHook((delay) => useNowMs(delay), { initialProps: 60000 });
  act(() => vi.advanceTimersByTime(30000));
  expect(result.current).toBe(0);
  visibility.mockReturnValue("hidden");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current).toBe(0);
  visibility.mockReturnValue("visible");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current).toBe(30000);
  rerender(1000);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current).toBe(31000);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
