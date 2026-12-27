import type { CopilotMessage } from "@copilot";

/** Stored messages have the id `${sessionId}:${ordinal}`; local ones do not. */
function parseMessageId(id: string): { sessionId: string; ordinal: number } | null {
  const match = /^(.+):(\d+)$/.exec(id);
  return match ? { sessionId: match[1], ordinal: Number(match[2]) } : null;
}

/** Position in the conversation, counted from 1. */
export function messageOrdinal(id: string): number | null {
  return parseMessageId(id)?.ordinal ?? null;
}

export function messageSessionId(id: string): string | null {
  return parseMessageId(id)?.sessionId ?? null;
}

/**
 * Puts the messages already seen in front of the current ones. The server only
 * returns the latest 50, so without this the start of a long conversation
 * disappears from the screen as it goes on.
 */
export function mergeMessageHistory(
  seen: readonly CopilotMessage[],
  current: readonly CopilotMessage[],
): CopilotMessage[] {
  const first = current.map(({ id }) => parseMessageId(id)).find((position) => position !== null);
  if (!first) return [...current];

  const older: CopilotMessage[] = [];
  // Walks back from the current window and stops at the first hole.
  for (let index = seen.length - 1, next = first.ordinal - 1; index >= 0; index -= 1) {
    const position = parseMessageId(seen[index].id);
    if (position?.sessionId !== first.sessionId || position.ordinal !== next) continue;
    older.push(seen[index]);
    next -= 1;
  }
  return [...older.reverse(), ...current];
}

/**
 * The position of every message. A local message gets the one its stored
 * version will have, so this survives the change of id when a run ends.
 */
export function messagePositions(messages: readonly CopilotMessage[]): number[] {
  let position = 0;
  return messages.map(({ id }) => (position = messageOrdinal(id) ?? position + 1));
}

/** Puts whole messages in the place of the ones that stopped arriving halfway. */
export function withWholeMessages(
  messages: readonly CopilotMessage[],
  whole: readonly CopilotMessage[],
): CopilotMessage[] {
  const byOrdinal = new Map(whole.map((message) => [messageOrdinal(message.id), message]));
  const positions = messagePositions(messages);
  return messages.map((message, index) => byOrdinal.get(positions[index]) ?? message);
}

/**
 * Leaves out messages that never reached the server. Their text is still in the
 * input, so showing them too would look as if they had been sent.
 */
export function withoutUnsentMessages(
  messages: readonly CopilotMessage[],
  sendFailed: boolean,
): CopilotMessage[] {
  return messages.filter((message, index) => {
    if (message.role !== "user" || !message.metadata?.optimistic) return true;
    const next = messages.at(index + 1);
    return next ? next.role === "assistant" : !sendFailed;
  });
}
