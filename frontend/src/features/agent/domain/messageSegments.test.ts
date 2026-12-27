import { describe, expect, it } from "vitest";
import type { ApprovalHistoryEntry } from "@/core/types/chatbot.types";
import { splitMessageSegments } from "./messageSegments";

const approved = (contentOffset: number): ApprovalHistoryEntry => ({
  contentOffset,
  decisions: [{ type: "approve" }],
});

describe("splitMessageSegments", () => {
  it("splits by characters, not UTF-16 units", () => {
    const history = [{ contentOffset: 3, decisions: [{ type: "reject" as const, message: "再難一點" }] }];
    expect(splitMessageSegments("好👍了改完", history)).toEqual([
      { kind: "text", text: "好👍了" },
      { kind: "decision", entry: history[0], message: "再難一點" },
      { kind: "text", text: "改完" },
    ]);
  });

  it("keeps the order of two decisions at the same position", () => {
    const history = [
      { contentOffset: 2, decisions: [{ type: "reject" as const, message: "first" }] },
      approved(2),
    ];
    expect(splitMessageSegments("abcd", history)).toEqual([
      { kind: "text", text: "ab" },
      { kind: "decision", entry: history[0], message: "first" },
      { kind: "decision", entry: history[1], message: null },
      { kind: "text", text: "cd" },
    ]);
  });

  it("puts a position beyond the text at the end", () => {
    const history = [approved(99)];
    expect(splitMessageSegments("abc", history)).toEqual([
      { kind: "text", text: "abc" },
      { kind: "decision", entry: history[0], message: null },
    ]);
  });

  it("shows a message sent with several calls of one round once", () => {
    const history: ApprovalHistoryEntry[] = [{
      contentOffset: 0,
      decisions: [
        { type: "approve" },
        { type: "reject", message: "配分都改成 5" },
        { type: "reject", message: "配分都改成 5" },
      ],
    }];
    expect(splitMessageSegments("", history)).toEqual([
      { kind: "decision", entry: history[0], message: "配分都改成 5" },
    ]);
  });

  it("returns only the text when nothing was decided", () => {
    expect(splitMessageSegments("abc", [])).toEqual([{ kind: "text", text: "abc" }]);
    expect(splitMessageSegments("", [])).toEqual([]);
  });
});

it("omits a legacy compaction segment but preserves the review and the actual reply", () => {
  const hidden = "## SESSION INTENT\nprivate\n## SUMMARY\nnotes\n## ARTIFACTS\nfiles\n## NEXT STEPS\nmore";
  const entry = approved(hidden.length);
  expect(splitMessageSegments(hidden + "已改好", [entry])).toEqual([
    { kind: "decision", entry, message: null }, { kind: "text", text: "已改好" },
  ]);
  expect(splitMessageSegments("## SUMMARY\nreal answer", [])).toHaveLength(1);
});
