import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFullscreenMonitoring } from "./useFullscreenMonitoring";

const fullscreen = vi.fn();
vi.mock("@/infrastructure/browser/fullscreen", () => ({
  isFullscreen: () => fullscreen(),
}));

describe("useFullscreenMonitoring", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("detects a display-only change and coalesces simultaneous fullscreen events", () => {
    vi.useFakeTimers();
    fullscreen.mockReturnValue(true);
    const mode = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => mode);
    const emitter = { emit: vi.fn().mockResolvedValue(undefined) };
    const { result, unmount } = renderHook(() => useFullscreenMonitoring({
      enabled: true, examSubmitted: false, emitter,
    }));
    act(() => {
      mode.matches = true;
      mode.dispatchEvent(new Event("change"));
      vi.advanceTimersByTime(100);
    });
    expect(result.current.interrupted).toBe(true);
    act(() => {
      mode.matches = false;
      mode.dispatchEvent(new Event("change"));
      document.dispatchEvent(new Event("fullscreenchange"));
      vi.advanceTimersByTime(100);
    });
    expect(result.current.interrupted).toBe(false);
    expect(emitter.emit).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("emits the browser observation at the settled callback time", () => {
    vi.useFakeTimers();
    fullscreen.mockReturnValue(false);
    const emitter = { emit: vi.fn().mockResolvedValue(undefined) };
    const { result } = renderHook(() => useFullscreenMonitoring({
      enabled: true,
      examSubmitted: false,
      emitter,
    }));
    act(() => document.dispatchEvent(new Event("fullscreenchange")));
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.interrupted).toBe(true);
    expect(emitter.emit).toHaveBeenCalledWith(expect.objectContaining({
      eventType: "exit_fullscreen_triggered",
    }));
  });
});
