import type { ExamQuestionType } from "@/core/entities/contest.entity";

export type ResultsView = "overview" | "table" | "heat";
export type ResultsKind = ExamQuestionType | "coding";

export interface DistributionRow {
  label: string;
  count: number;
  correct?: boolean;
  pending?: boolean;
}

export interface ResultsQuestion {
  id: string;
  label: string;
  kind: ResultsKind;
  prompt: string;
  maxScore: number;
  /** False for questions excluded from the total. */
  counted: boolean;
  /** Students with an answer (coding: with a submission). */
  answered: number;
  average: number | null;
  /** average / maxScore, as a 0–1 ratio. */
  rate: number | null;
  distribution: DistributionRow[];
  /** Students the shares are taken over; defaults to the sum of the rows. Multiple choice counts each pick. */
  respondents?: number;
  /** Short answers only: what students wrote, grouped by the score it earned. */
  answerGroups?: AnswerGroups;
}

export interface AnswerGroupRow {
  text: string;
  count: number;
  /** Set on the folded row: how many kinds of answer it holds. Its text is empty. */
  otherKinds?: number;
}

export interface AnswerGroups {
  full: AnswerGroupRow[];
  partial: AnswerGroupRow[];
  zero: AnswerGroupRow[];
  ungraded: number;
  unanswered: number;
}

export interface ResultsStudent {
  id: string;
  name: string;
  rank: number | null;
  total: number | null;
  /** Coding only: problems accepted, penalty minutes and submissions across problems. */
  solved?: number;
  penalty?: number;
  submissions?: number;
}

export interface ResultsCell {
  score: number | null;
  max: number;
  status?: string;
  tries?: number;
  pending?: boolean;
  answered: boolean;
}

export interface ResultsData {
  questions: ResultsQuestion[];
  /** Already sorted for the table and heatmap. */
  students: ResultsStudent[];
  cells: Map<string, ResultsCell>;
}

export const cellKey = (questionId: string, studentId: string) => questionId + ":" + studentId;

/** DOM id of a question section in the overview, used to scroll to it. */
export const questionAnchor = (questionId: string) => "results-question-" + questionId;

const VIEWS: readonly ResultsView[] = ["overview", "table", "heat"];

export function parseResultsView(params: URLSearchParams): ResultsView {
  const view = params.get("view");
  if (view) return VIEWS.includes(view as ResultsView) ? (view as ResultsView) : "overview";
  // Old matrix links arrive as tab=standings&grading_view=matrix, so the matrix check comes first.
  if (params.get("grading_view") === "matrix") return "table";
  if (params.get("tab") === "standings") return "heat";
  return "overview";
}

export function summarizeTotals(totals: number[], maxTotal: number): { highest: number | null; passRate: number | null } {
  if (!totals.length) return { highest: null, passRate: null };
  const line = maxTotal * 0.6;
  return {
    highest: Math.max(...totals),
    passRate: totals.filter((total) => total >= line).length / totals.length,
  };
}

/** 0 means no data; 1–5 run from a light tint to full green. */
export function rateStep(rate: number | null): 0 | 1 | 2 | 3 | 4 | 5 {
  if (rate === null || Number.isNaN(rate)) return 0;
  if (rate <= 0) return 1;
  if (rate < 0.4) return 2;
  if (rate < 0.7) return 3;
  if (rate < 0.9) return 4;
  return 5;
}

export function formatBandLabel(rangeLabel: string): string {
  return rangeLabel.replace("%", "").replace("-", "–");
}
