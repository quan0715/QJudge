import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useExamMonitoring } from "./useExamMonitoring";

describe("useExamMonitoring", () => {
  it("silently blocks the context menu only while monitoring is active", () => {
    const onBlockedAction = vi.fn();
    const emitter = { emit: vi.fn().mockResolvedValue(undefined) };
    const { unmount } = renderHook(() => useExamMonitoring({ enabled: true, emitter, onBlockedAction }));
    const openMenu = () => document.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(openMenu()).toBe(false);
    expect(onBlockedAction).not.toHaveBeenCalled();
    expect(emitter.emit).not.toHaveBeenCalled();
    unmount();
    expect(openMenu()).toBe(true);
  });

  it("routes a first paste as an informational event without a warning", () => {
    const onBlockedAction = vi.fn();
    const emitter = { emit: vi.fn().mockResolvedValue(undefined) };
    renderHook(() => useExamMonitoring({ enabled: true, emitter, onBlockedAction }));
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => "private" } });
    act(() => document.dispatchEvent(paste));
    expect(emitter.emit).toHaveBeenCalledWith({
      eventType: "clipboard_action", clientOccurredAtMs: expect.any(Number),
      payload: { reason: expect.any(String), severity: "info", source: "clipboard_detector", action: "paste", matched_local_copy: false },
    });
    expect(onBlockedAction).not.toHaveBeenCalled();
  });
});
