import type { ContestType } from "@/core/entities/contest.entity";
import { parseResultsState, type ResultsPage } from "./resultsModel";

// Not ai_session_id: the AI chat panel keeps its own session under that name on every page.
const WORKBENCH_PARAM_KEYS = ["grading_question", "grading_student", "ai_grading_question"] as const;

/** A paper exam's grading workbench: its own mode, or a link straight to a question or student. */
export function isGradeWorkbenchMode(params: URLSearchParams, contestType: ContestType): boolean {
  if (contestType !== "paper_exam") return false;
  if (params.get("mode") === "work") return true;
  return WORKBENCH_PARAM_KEYS.some((key) => Boolean(params.get(key)));
}

/** A coding exam's submission list: its own mode, or the old grade-step and overview links to it. */
export function isSubmissionsMode(params: URLSearchParams, contestType: ContestType): boolean {
  if (contestType !== "coding") return false;
  return params.get("mode") === "submissions" || params.get("tab") === "submissions" || Boolean(params.get("grading_student"));
}

/** Which page under results the address opens: grading surfaces first, then the table or overview. */
export function resultsPage(params: URLSearchParams, contestType: ContestType): ResultsPage {
  if (isGradeWorkbenchMode(params, contestType)) return "work";
  if (isSubmissionsMode(params, contestType)) return "submissions";
  return parseResultsState(params).page;
}
