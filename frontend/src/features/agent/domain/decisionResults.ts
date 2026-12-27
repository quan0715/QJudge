import type {
  CopilotApprovalDecision,
  CopilotApprovalRequest,
  CopilotMessage,
  CopilotToolPart,
} from "@copilot";
import type { ApprovalHistoryEntry } from "@/core/types/chatbot.types";
import { isRecord } from "./proposals";

/** The calls that wait for the teacher; the same list as the service's approval policy. */
const APPROVED_ACTIONS: Record<string, readonly string[]> = {
  qjudge_grading: ["grade", "batch_grade", "ungrade"],
  qjudge_appeals: ["send"],
  qjudge_contest_manager: ["create", "update", "reorder", "add_domains", "rename_domains", "delete_domains"],
  qjudge_coding_problems: ["create", "update", "delete"],
  qjudge_exam: ["create", "update", "delete", "import_from_bank", "batch_create"],
};

/** These add every question in their `items`. */
const MANY_QUESTIONS: readonly unknown[] = ["batch_create", "import_from_bank"];

/** How many changes one call makes; null when its input does not tell. */
function changesIn(input: unknown): number | null {
  if (!isRecord(input) || !MANY_QUESTIONS.includes(input.action)) return 1;
  return Array.isArray(input.items) && input.items.length > 0 ? input.items.length : null;
}

/** How many changes the teacher decided on in one action. Null when nobody can tell. */
export interface DecisionCount {
  applied: number | null;
  declined: number | null;
}

/** What the teacher decided, for each action. `leftOut` are the ones that `answerCard` could not approve. */
export function countDecisions(
  decisions: readonly CopilotApprovalDecision[],
  actions: CopilotApprovalRequest["actions"],
  leftOut: readonly number[] = [],
): DecisionCount[] {
  return decisions.map((decision, index) => {
    if (leftOut.includes(index)) return { applied: 0, declined: 0 };
    const total = changesIn(actions[index]?.arguments);
    if (decision.type === "reject") return { applied: 0, declined: total };
    if (decision.type === "approve") return { applied: total, declined: 0 };
    const applied = changesIn(decision.args);
    return { applied, declined: total === null || applied === null ? null : total - applied };
  });
}

export interface DecisionTarget {
  action: string;
  questionId: string | null;
  /** How many changes this call made; null when nobody can tell. */
  count: number | null;
}

/** What came of one round of decisions. A null count is there, but nobody can tell how many. */
export interface DecisionResult {
  applied: DecisionTarget[];
  failed: DecisionTarget[];
  running: number | null;
  /** Approved, but the run ended before it got there. */
  notRun: number | null;
  declined: number | null;
}

/** A tool's result can come as an object or as JSON. */
export function parseOutput(output: unknown): unknown {
  if (typeof output !== "string") return output;
  try {
    return JSON.parse(output);
  } catch {
    return output;
  }
}

/** What a tool returned, without the wrappings it can come in. */
export function resultsIn(output: unknown): Record<string, unknown>[] {
  const result = parseOutput(output);
  if (Array.isArray(result)) {
    return result.flatMap((block) => (isRecord(block) && block.type === "text" ? resultsIn(block.text) : []));
  }
  if (!isRecord(result)) return [];
  return [result, ...(isRecord(result.result) ? resultsIn(result.result) : [])];
}

const isDone = ({ state }: CopilotToolPart) => state === "output-ready" || state === "error";

/** A tool that could not do its work still returns normally, and says so in its result. */
const hasFailed = ({ state, output }: CopilotToolPart) =>
  state === "error" || resultsIn(output).some(({ error, is_error }) => error === true || is_error === true);

/** A failed call takes back what it did so far, unless that fails as well. */
const hasLeftovers = ({ output }: CopilotToolPart) =>
  resultsIn(output).some(({ rollback_failed_ids: ids }) => Array.isArray(ids) && ids.length > 0);

function writes({ parts }: CopilotMessage): (Omit<DecisionTarget, "count"> & { part: CopilotToolPart })[] {
  return parts.flatMap((part) => {
    if (part.type !== "tool" || !isRecord(part.input)) return [];
    const { action, question_id } = part.input;
    if (typeof action !== "string" || !APPROVED_ACTIONS[part.toolName]?.includes(action)) return [];
    return [{ action, questionId: typeof question_id === "string" ? question_id : null, part }];
  });
}

const sum = (numbers: readonly (number | null)[]) =>
  numbers.reduce<number | null>((total, number) => (total === null || number === null ? null : total + number), 0);

/**
 * One result for each round. A declined call leaves no trace among the tool
 * calls, so the approved ones of all rounds match the writes in order.
 */
export function decisionResults(
  message: CopilotMessage,
  rounds: readonly ShownDecision[],
  isRunning: boolean,
): DecisionResult[] {
  const calls = writes(message);
  let next = 0;
  return rounds.map(({ entry: { decisions }, counts }) => {
    const approved = decisions.flatMap(({ type }, index) => (type === "reject" ? [] : [index]));
    const own = approved.map((index, order) => {
      const call = calls.at(next + order);
      if (counts) return { call, decided: counts[index]?.applied ?? null };
      // The input of an edited call can still be the one from before the edit.
      const isKnown = call && (decisions[index].type === "approve" || !MANY_QUESTIONS.includes(call.action));
      return { call, decided: isKnown ? changesIn(call.part.input) : null };
    });
    next += approved.length;
    const done = own.flatMap(({ call, decided }) => (call && isDone(call.part) ? [{ ...call, decided }] : []));
    const targets = (failed: boolean) =>
      done
        .filter(({ part }) => hasFailed(part) === failed)
        .map(({ action, questionId, part, decided }): DecisionTarget => ({
          action,
          questionId,
          count: failed && hasLeftovers(part) ? null : decided,
        }));
    const open = own.filter(({ call }) => !call || !isDone(call.part));
    const openCount = counts || open.length === 0 ? sum(open.map(({ decided }) => decided)) : null;
    return {
      applied: targets(false),
      failed: targets(true),
      running: isRunning ? openCount : 0,
      notRun: isRunning ? 0 : openCount,
      declined: counts
        ? sum(counts.map(({ declined }) => declined))
        : approved.length === decisions.length
          ? 0
          : null,
    };
  });
}

/** Calls that may have changed an exam. A failed one counts: it can have done part of its work. */
export const finishedExamWrites = (message: CopilotMessage): string[] =>
  writes(message)
    .filter(({ part }) => part.toolName === "qjudge_exam" && isDone(part))
    .map(({ part }) => part.toolCallId);

/** Decisions made on this page; the server returns them only with the next load. */
export interface SentDecision {
  /** Position of the reply in the conversation. */
  position: number;
  /** Which round of that reply, or an earlier one: this page may not have seen every round. */
  index: number;
  entry: ApprovalHistoryEntry;
  /** Places of approved actions that could not be sent as approved. */
  leftOut: number[];
  counts: DecisionCount[];
}

export interface ShownDecision {
  entry: ApprovalHistoryEntry;
  leftOut: number[];
  /** Null unless the round was surely decided on this page: the server does not store them. */
  counts: DecisionCount[] | null;
}

const typesOf = ({ decisions }: ApprovalHistoryEntry) => decisions.map(({ type }) => type).join();

/**
 * Nothing in a stored round tells who decided it. The server adds rounds at the
 * end, so an unseen one can only move a round of this page further back. Its
 * place is proven when there is no room for that: behind it are as many stored
 * rounds as this page has decided since.
 */
export function withSentDecisions(
  stored: readonly ApprovalHistoryEntry[],
  sent: readonly SentDecision[],
): ShownDecision[] {
  const returned = sent.filter(({ index }) => index < stored.length);
  return [
    ...stored.map((entry, index) => {
      const own = returned.find(
        (item, order) =>
          item.index === index &&
          stored.length - index === returned.length - order &&
          typesOf(item.entry) === typesOf(entry),
      );
      return { entry, leftOut: own?.leftOut ?? [], counts: own?.counts ?? null };
    }),
    ...sent
      .filter(({ index }) => index >= stored.length)
      .map(({ entry, leftOut, counts }) => ({ entry, leftOut, counts })),
  ];
}
