import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFieldAutoSave } from "./useFieldAutoSave";

describe("useFieldAutoSave", () => {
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
