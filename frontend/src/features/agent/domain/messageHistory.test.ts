import { describe, expect, it } from "vitest";
import type { CopilotMessage } from "@copilot";
import {
  mergeMessageHistory,
  messageOrdinal,
  messagePositions,
  withoutUnsentMessages,
} from "./messageHistory";

const message = (id: string, text = "", role: CopilotMessage["role"] = "assistant"): CopilotMessage => ({
  id,
  role,
  createdAt: new Date("2026-12-25T00:00:00Z"),
  parts: [{ type: "text", text }],
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);
const messages = (from: number, to: number, session = "s1") =>
  range(from, to).map((ordinal) => message(`${session}:${ordinal}`));
const ordinals = (list: readonly CopilotMessage[]) => list.map(({ id }) => messageOrdinal(id));

describe("messageOrdinal", () => {
  it("reads the position from a stored message id only", () => {
    expect(messageOrdinal("5f0c-1:42")).toBe(42);
    expect(messageOrdinal("5f0c-1")).toBeNull();
    expect(messageOrdinal("run-7-assistant")).toBeNull();
  });
});

describe("mergeMessageHistory", () => {
  it("leaves no gap when the latest-50 window moves forward", () => {
    const merged = mergeMessageHistory(messages(1, 100), messages(53, 102));
    expect(ordinals(merged)).toEqual(range(1, 102));
  });

  it("takes a message that is still streaming from the current window", () => {
    const merged = mergeMessageHistory(
      [message("s1:1"), message("s1:2", "Che")],
      [message("s1:2", "Checked")],
    );
    expect(merged).toEqual([message("s1:1"), message("s1:2", "Checked")]);
  });

  it("drops everything seen before when the session changed", () => {
    const next = messages(3, 4, "s2");
    expect(mergeMessageHistory(messages(1, 2), next)).toEqual(next);
    expect(mergeMessageHistory(messages(1, 2), [])).toEqual([]);
  });

  it("drops messages that no longer connect to the current window", () => {
    // Another device added more than one window since: showing 1-50 next to
    // 61-110 would hide 51-60, so they have to be loaded again.
    expect(ordinals(mergeMessageHistory(messages(1, 50), messages(61, 110)))).toEqual(range(61, 110));
  });

  it("replaces a sent message with its stored version instead of keeping both", () => {
    const seen = [...messages(1, 2), message("local-uuid", "Hi", "user"), message("run-1-assistant")];
    expect(ordinals(mergeMessageHistory(seen, messages(1, 4)))).toEqual([1, 2, 3, 4]);
  });
});

describe("messagePositions", () => {
  it("gives a sent message the position its stored version will have", () => {
    const local = [message("local-uuid", "Hi", "user"), message("run-1-assistant")];
    expect(messagePositions([...messages(5, 6), ...local])).toEqual([5, 6, 7, 8]);
    expect(messagePositions(messages(5, 8))).toEqual([5, 6, 7, 8]);
    expect(messagePositions(local)).toEqual([1, 2]);
  });
});

describe("withoutUnsentMessages", () => {
  const sent = (id: string): CopilotMessage => ({
    ...message(id, "Hi", "user"),
    metadata: { optimistic: true },
  });

  it("keeps a message that is on its way", () => {
    const list = [message("s1:1", "Hi", "user"), message("s1:2"), sent("a")];
    expect(withoutUnsentMessages(list, false)).toEqual(list);
  });

  it("hides the message that failed to send, whose text is still in the input", () => {
    const list = [message("s1:1", "Hi", "user"), message("s1:2")];
    expect(withoutUnsentMessages([...list, sent("a")], true)).toEqual(list);
  });

  it("does not bring a failed message back once the next one was accepted", () => {
    const accepted = [sent("b"), message("run-1-assistant")];
    expect(withoutUnsentMessages([sent("a"), ...accepted], false)).toEqual(accepted);
  });
});
