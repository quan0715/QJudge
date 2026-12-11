import type { ContestStatus, ContestType } from "@/core/entities/contest.entity";
import { getClassroomContestAdminPath } from "./contestRoutePolicy";

export const EXAM_STEPS = ["compose", "publish", "proctor", "grade", "results"] as const;
export type ExamStep = (typeof EXAM_STEPS)[number];
type StepState = "done" | "current" | "upcoming";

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
  contestType: ContestType;
  pendingGrading: number | null;
};

export function defaultExamStep(input: LifecycleInput, nowMs: number): ExamStep {
  if (input.status === "draft") return "publish";
  if (nowMs < input.startMs) return "publish";
  if (nowMs < input.endMs) return "proctor";
  if (input.resultsPublished || input.contestType === "coding" || input.pendingGrading === 0) return "results";
  return "grade";
}

export function examStepStates(current: ExamStep, natural: ExamStep): Record<ExamStep, StepState> {
  const boundary = EXAM_STEPS.indexOf(natural);
  return Object.fromEntries(EXAM_STEPS.map((step, index) => [
    step, step === current ? "current" : index < boundary ? "done" : "upcoming",
  ])) as Record<ExamStep, StepState>;
}

export function legacyAdminStep(params: URLSearchParams, contestType: ContestType): ExamStep | null {
  switch (params.get("panel")) {
    case "problem_editor": return "compose";
    case "settings": return "publish";
    case "participants":
    case "clarifications": return "proctor";
    case "grading":
    case "ai-grading": return "grade";
    case "grading-workbench":
      return contestType === "coding" || params.get("workbench_mode") === "edit" ? "compose" : "grade";
    case "standings":
    case "statistics": return "results";
    case "overview":
      switch (params.get("tab")) {
        case "submissions": return contestType === "coding" ? "grade" : null;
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
