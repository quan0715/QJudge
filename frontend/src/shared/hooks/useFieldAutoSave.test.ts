import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFieldAutoSave } from "./useFieldAutoSave";

describe("useFieldAutoSave", () => {
  it("flushes pending edits to their original target without changing the next target's status", async () => {
    const first = vi.fn().mockResolvedValue(undefined);
    const second = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      target => useFieldAutoSave({ target, write: target === "p1" ? first : second }),
      { initialProps: "p1" },
    );
    act(() => result.current.debouncedSaveField("title", "Draft"));
    await act(async () => rerender("p2"));
    expect(first).toHaveBeenCalledWith("title", "Draft");
    expect(second).not.toHaveBeenCalled();
    expect(result.current.globalStatus).toBe("idle");
    await act(async () => result.current.saveField("title", "New"));
    expect(second).toHaveBeenCalledWith("title", "New");
    expect(result.current.globalStatus).toBe("saved");
  });

  it("drops queued saves so closing the editor sends nothing", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useFieldAutoSave({ target: "p1", write }));
    act(() => {
      result.current.debouncedSaveField("title", "Draft");
      result.current.debouncedSaveField("hint", "Hint");
      result.current.discardPending();
    });
    await act(async () => unmount());
    expect(write).not.toHaveBeenCalled();
  });
});
