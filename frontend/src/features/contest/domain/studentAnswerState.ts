import { isSubmissionInProgress } from "@/core/config/status.config";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import type { ContestRuntimeNavigatorState } from "../contexts/contestRuntimeNavigatorStore";
import { isOpenAnswerDocument } from "@/shared/ui/editor/openAnswerDocument/openAnswerDocument";

export function hasAnswerContent(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value !== "object") return true; // Option zero is valid.
  return isOpenAnswerDocument(value) && value.nodes.some(node =>
    node.children.some(child => (child.type === "math" ? child.latex : child.text).trim().length > 0)
  );
}

export function codingAnswerState(
  item: ContestProblemSummary,
  navigator: Pick<ContestRuntimeNavigatorState, "answeredIds" | "judgeStatuses" | "judgeVerdicts">,
) {
  const judge = navigator.judgeStatuses?.[item.problemId];
  const verdict = navigator.judgeVerdicts?.[item.problemId] ?? item.userStatus;
  const accepted = navigator.answeredIds.has(item.id) || item.userStatus === "AC" || judge === "accepted" || verdict === "AC";
  const judging = judge === "judging" || (!judge && isSubmissionInProgress(verdict));
  const rejected = judge === "rejected" || (!!verdict && verdict !== "NS" && verdict !== "AC" && !judging);
  const state = judging ? "judging" : accepted ? "answered" : rejected ? "rejected" : "notSubmitted";
  return { state, accepted, judging, rejected, verdict: rejected && verdict !== "NS" ? verdict : undefined } as const;
}

export function unwrapExamAnswerValue(answer: Record<string, unknown>): unknown {
  if ("selected" in answer) return answer.selected;
  if ("document" in answer && isOpenAnswerDocument(answer.document)) return answer.document;
  if ("text" in answer) return answer.text;
  return answer;
}
