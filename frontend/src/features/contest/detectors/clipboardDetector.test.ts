import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TFunction } from "i18next";
import { writeClipboardText } from "@/shared/utils/clipboard";
import { ClipboardDetector } from "./clipboardDetector";
import type { ViolationEvent } from "./types";

const detector = new ClipboardDetector(((key: string) => key) as TFunction);
const emit = vi.fn<(event: ViolationEvent) => void>();
let input: HTMLTextAreaElement;

function dispatchClipboard(type: "copy" | "cut" | "paste", plainText = "") {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => plainText } });
  input.dispatchEvent(event);
  return event;
}

describe("ClipboardDetector", () => {
  beforeEach(() => {
    if (!crypto.subtle) vi.stubGlobal("crypto", webcrypto);
    input = document.createElement("textarea");
    document.body.append(input);
    detector.start(emit);
  });
  afterEach(() => {
    detector.stop();
    input.remove();
    emit.mockClear();
    vi.unstubAllGlobals();
  });

  it.each(["copy", "cut"] as const)("suppresses %s and repeated matching pastes, logs only a mismatch", async (action) => {
    input.value = "a學生\n草稿z";
    input.setSelectionRange(1, input.value.length - 1);
    dispatchClipboard(action);
    expect(dispatchClipboard("paste", "學生\r\n草稿").defaultPrevented).toBe(false);
    dispatchClipboard("paste", "學生\n草稿");
    dispatchClipboard("paste", "private unmatched text");
    await vi.waitFor(() => expect(emit).toHaveBeenCalledOnce());
    expect(emit.mock.calls[0][0]).toEqual({
      detectorId: "clipboard", eventType: "clipboard_action", severity: "info",
      message: "exam.unmatchedPaste", clientOccurredAtMs: expect.any(Number),
      metadata: { source: "clipboard_detector", action: "paste", matched_local_copy: false },
    });
  });

  it("uses the latest copy at paste time, including copy buttons and editor-provided text", async () => {
    await writeClipboardText("sample input");
    dispatchClipboard("paste", "sample input");
    dispatchClipboard("copy", "editor serialization");
    dispatchClipboard("paste", "editor serialization");
    dispatchClipboard("paste", "sample input");
    await vi.waitFor(() => expect(emit).toHaveBeenCalledOnce());
  });

  it("drops pending comparisons and clears the fingerprint when monitoring restarts", async () => {
    await writeClipboardText("old answer");
    dispatchClipboard("paste", "pending mismatch");
    detector.stop();
    detector.start(emit);
    dispatchClipboard("paste");
    dispatchClipboard("paste", "old answer");
    await new Promise<void>(resolve => setTimeout(resolve, 10));
    expect(emit).toHaveBeenCalledOnce();
  });
});
