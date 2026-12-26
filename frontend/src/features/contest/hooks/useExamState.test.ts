import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useExamState } from "./useExamState";

describe("useExamState", () => {
  it("reflects the server-projected locked state without creating an event authority", () => {
    const { result } = renderHook(() => useExamState({
      contestId: "contest-1",
      examStatus: "locked",
      isExamMonitored: true,
      isBypassed: false,
      requestFullscreen: vi.fn(),
    }));

    expect(result.current.examState.isLocked).toBe(true);
  });
});

it("shows unlock only for a transition within the same contest", () => {
  const { result, rerender } = renderHook(({ id, locked }) => useExamState({
    contestId: id, examStatus: locked ? "locked" : "paused", isExamMonitored: true,
    isBypassed: false, requestFullscreen: vi.fn(),
  }), { initialProps: { id: "1", locked: true } });
  rerender({ id: "2", locked: false });
  expect(result.current.showUnlockNotification).toBe(false);
  rerender({ id: "2", locked: true });
  rerender({ id: "2", locked: false });
  expect(result.current.showUnlockNotification).toBe(true);
  rerender({ id: "3", locked: false });
  expect(result.current.showUnlockNotification).toBe(false);
});
