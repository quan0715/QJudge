import type { CopilotMessage } from "@copilot";
import type { ApprovalHistoryEntry } from "@/core/types/chatbot.types";

export type MessageSegment =
  | { kind: "text"; text: string }
  | { kind: "decision"; entry: ApprovalHistoryEntry; message: string | null };

/** The rounds of decisions the server has stored with a reply. */
export function approvalHistory(message: CopilotMessage): ApprovalHistoryEntry[] {
  const part = message.parts.find(({ type }) => type === "data-approval-history");
  return part && "data" in part ? (part.data as ApprovalHistoryEntry[]) : [];
}

function teacherMessage(entry: ApprovalHistoryEntry): string | null {
  // One reply can be attached to several rejected calls of the same round.
  const messages = new Set(entry.decisions.flatMap(({ message }) => message || []));
  return [...messages].join("\n") || null;
}

/** Splits a reply at the points where the teacher decided on its proposals. */
export function splitMessageSegments(
  text: string,
  history: readonly ApprovalHistoryEntry[],
): MessageSegment[] {
  // The server counts Unicode characters; string indexes count UTF-16 units.
  const characters = Array.from(text);
  const segments: MessageSegment[] = [];
  let position = 0;
  const pushText = (end: number) => {
    const part = characters.slice(position, end).join("");
    // Old workers persisted the compactor template as an answer. Hide only
    // matching assistant segments, keeping offsets and later teacher decisions.
    const internal = /^\s*## SESSION INTENT\s*\n/.test(part)
      && /^## SUMMARY\s*$/m.test(part) && /^## NEXT STEPS\s*$/m.test(part);
    if (part && !internal) segments.push({ kind: "text", text: part });
    position = Math.max(position, end);
  };

  for (const entry of history) {
    pushText(entry.contentOffset);
    segments.push({ kind: "decision", entry, message: teacherMessage(entry) });
  }
  pushText(characters.length);
  return segments;
}
