import type { ContestStatus, ContestType } from "@/core/entities/contest.entity";
import { getClassroomContestAdminPath } from "./contestRoutePolicy";

export const EXAM_STEPS = ["compose", "publish", "proctor", "results"] as const;
export type ExamStep = (typeof EXAM_STEPS)[number];

export function isExamStep(value: string | undefined): value is ExamStep {
  return EXAM_STEPS.some((step) => step === value);
}

export function examStepPath(classroomId: string, contestId: string, step?: ExamStep): string {
  const root = getClassroomContestAdminPath(classroomId, contestId);
  return step ? root + "/" + step : root;
}

type LifecycleInput = {
  status: ContestStatus;
  startMs: number;
  endMs: number;
  resultsPublished: boolean;
};

/** Grading and appeals are work on the scores, so once the exam ends it rests on results. */
export function defaultExamStep(input: LifecycleInput, nowMs: number): ExamStep {
  if (input.status === "draft") return "publish";
  if (nowMs < input.startMs) return "publish";
  if (nowMs < input.endMs) return "proctor";
  return "results";
}

/** The retired grading step's address segment. */
export const RETIRED_GRADE_STEP = "grade";

/**
 * Grading folded into results: the coding grade page was its submission list,
 * and the paper appeals list is now the workbench's appeal filter.
 */
export function retiredGradeSearch(params: URLSearchParams, contestType: ContestType): URLSearchParams {
  const next = new URLSearchParams(params);
  if (contestType === "coding") {
    next.set("mode", "submissions");
  } else if (next.get("view") === "appeals") {
    next.delete("view");
    next.set("mode", "work");
  }
  return next;
}

export function legacyAdminStep(params: URLSearchParams, contestType: ContestType): ExamStep | null {
  // Grading lives under results, as its workbench (paper) or submission list (coding).
  switch (params.get("panel")) {
    case "problem_editor": return "compose";
    case "settings": return "publish";
    case "participants":
    case "clarifications": return "proctor";
    case "grading":
    case "ai-grading": return "results";
    case "grading-workbench":
      return contestType === "coding" || params.get("workbench_mode") === "edit" ? "compose" : "results";
    case "standings":
    case "statistics": return "results";
    case "overview":
      switch (params.get("tab")) {
        case "submissions": return contestType === "coding" ? "results" : null;
        case "questionStats":
        case "standings":
        case "statistics": return "results";
        case "clarifications":
        case "participants": return "proctor";
        default: return null;
      }
    default: return null;
  }
}
