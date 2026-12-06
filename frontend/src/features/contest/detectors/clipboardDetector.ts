import type { TFunction } from "i18next";
import { observeClipboardWrites } from "@/shared/utils/clipboard";
import type { ExamDetector, ViolationEvent } from "./types";

function selectedText(target: EventTarget | null): string {
  if (
    (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) &&
    target.selectionStart !== null && target.selectionEnd !== null
  ) {
    return target.value.slice(target.selectionStart, target.selectionEnd);
  }
  return document.getSelection()?.toString() ?? "";
}

async function fingerprint(text: string): Promise<string> {
  // Clipboard line endings can change on a round trip through the OS.
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, "\n"));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export class ClipboardDetector implements ExamDetector {
  readonly id = "clipboard" as const;
  readonly severity = "info" as const;
  private listeners?: AbortController;

  private readonly t: TFunction;

  constructor(t: TFunction) { this.t = t; }

  start(onViolation: (event: ViolationEvent) => void): void {
    this.stop();
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    let lastCopy: Promise<string | null> | undefined;
    const remember = (text: string) => {
      if (text) lastCopy = fingerprint(text).catch(() => null);
    };
    observeClipboardWrites(remember, signal);

    for (const type of ["copy", "cut"] as const) {
      // Capture before a cut removes the selection. Rich editors can replace
      // that text with their own serialization while handling the event.
      document.addEventListener(type, event => remember(selectedText(event.target)), { capture: true, signal });
      document.addEventListener(type, event => remember(event.clipboardData?.getData("text/plain") ?? ""), { signal });
    }

    document.addEventListener("paste", async (event) => {
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      const clientOccurredAtMs = Date.now();
      if (lastCopy) {
        const [copied, pasted] = await Promise.all([lastCopy, fingerprint(text).catch(() => null)]);
        if (!copied || !pasted || copied === pasted) return;
      }
      if (signal.aborted) return;
      onViolation({
        detectorId: this.id,
        eventType: "clipboard_action",
        clientOccurredAtMs,
        message: this.t("exam.unmatchedPaste", "Paste did not match the last in-exam copy"),
        severity: this.severity,
        metadata: { source: "clipboard_detector", action: "paste", matched_local_copy: false },
      });
    }, { capture: true, signal });

    document.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });
  }

  stop(): void {
    this.listeners?.abort();
    this.listeners = undefined;
  }
}
