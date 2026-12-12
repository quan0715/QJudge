import type { PageContextSegment } from "@/core/types/chatbot.types";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";

export function codingProblemPageContext(
  problem: ContestProblemSummary,
): PageContextSegment {
  return {
    type: "problem",
    label: `${problem.label}. ${problem.title}`,
    ids: { binding_id: problem.id, problem_id: problem.problemId },
  };
}
