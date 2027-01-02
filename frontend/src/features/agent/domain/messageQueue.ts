export interface WaitingMessage {
  readonly text: string;
  /** The destination when the teacher queued the request, even across a remount. */
  readonly workspace?: string;
  /** It is on its way and can no longer be taken back. */
  readonly isSending: boolean;
}

/** Text that comes back to the input, in front of what was typed meanwhile. */
export function putBack(text: string, draft: string): string {
  return draft.trim() === "" ? text : `${text}\n\n${draft}`;
}

export type ReturnedText = ReturnType<typeof createReturnedText>;

/** Text on its way back to the input, which cannot take it while the teacher composes a character. */
export function createReturnedText() {
  let returned: string | null = null;
  const listeners = new Set<() => void>();
  const update = (next: string | null) => {
    returned = next;
    listeners.forEach((listener) => listener());
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => returned,
    add(text: string) {
      update(returned === null ? text : putBack(returned, text));
    },
    /** Gives the text out once. */
    take(): string | null {
      const text = returned;
      if (text !== null) update(null);
      return text;
    },
  };
}

/**
 * What a message has waited for: a run that was seen, or only a connection,
 * behind which there may have been no run at all.
 */
export type WaitedFor = "nothing" | "connection" | "run";

export type MessageQueue = ReturnType<typeof createMessageQueue>;

/**
 * Holds the one message that waits for the assistant. It lives above the page,
 * which can be replaced meanwhile, and gives the message out only once.
 */
export function createMessageQueue() {
  let waiting: WaitingMessage | null = null;
  let sessionId: string | null = null;
  let waitedFor: WaitedFor = "nothing";
  const listeners = new Set<() => void>();
  const update = (next: WaitingMessage | null) => {
    waiting = next;
    listeners.forEach((listener) => listener());
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => waiting,
    /** False when another message is waiting. */
    add(text: string, workspace?: string): boolean {
      if (waiting) return false;
      sessionId = null;
      waitedFor = "nothing";
      update({ text, workspace, isSending: false });
      return true;
    },
    /** Gives the text out for sending; null when there is none, or when it is on its way. */
    begin(): string | null {
      if (!waiting || waiting.isSending) return null;
      const { text } = waiting;
      update({ ...waiting, isSending: true });
      return text;
    },
    /** Sending is over, whatever came of it. */
    finish() {
      update(null);
    },
    /** Gives the text back and forgets it; null as for `begin`. */
    cancel(): string | null {
      if (!waiting || waiting.isSending) return null;
      const { text } = waiting;
      update(null);
      return text;
    },
    /** Tells what the page shows while the message waits. The first conversation is the one it was written in. */
    follow(shownSessionId: string, waitsFor: WaitedFor) {
      if (!waiting) return;
      sessionId ??= shownSessionId;
      if (waitedFor !== "run" && waitsFor !== "nothing") waitedFor = waitsFor;
    },
    isOf: (shownSessionId: string) => sessionId === null || sessionId === shownSessionId,
    /** Since the message was added. The outcome of a run matters only to a message that waited for it. */
    waitedFor: () => waitedFor,
  };
}
