import type { ExamQuestionType } from "@/core/entities/contest.entity";

export type ResultsPerspective = "questions" | "students";
/** The overview, or the full score table that is its own view under results. */
export type ResultsPage = "overview" | "table";
export type ResultsKind = ExamQuestionType | "coding";

export interface DistributionRow {
  label: string;
  count: number;
  correct?: boolean;
  pending?: boolean;
  /** What a wrong result means: amber for slow, red for wrong. */
  tone?: "warning" | "danger";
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
  /** Students who left it blank (coding: never submitted). */
  unanswered: number;
  /** Students whose graded answer earned nothing. */
  zero: number;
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

const PERSPECTIVES: readonly ResultsPerspective[] = ["questions", "students"];
/** Old addresses of the student table and standings, which now land on the score table. */
const LEGACY_TABLE_VIEWS = new Set(["heat", "table"]);

export function parseResultsState(params: URLSearchParams): { page: ResultsPage; view: ResultsPerspective } {
  const view = params.get("view") ?? "";
  if (params.get("mode") === "table" || params.get("layout") === "table" || LEGACY_TABLE_VIEWS.has(view)
    || params.get("tab") === "standings" || params.get("grading_view") === "matrix") {
    return { page: "table", view: "students" };
  }
  // Questions show as tiles and students as a list; an old layout key chooses nothing.
  return { page: "overview", view: PERSPECTIVES.includes(view as ResultsPerspective) ? (view as ResultsPerspective) : "questions" };
}

/** Whether the address opens the score table rather than the overview. */
export const isResultsTableMode = (params: URLSearchParams) => parseResultsState(params).page === "table";

/** Below this share of the points a student or a question needs a look; the same line as passing. */
export const ATTENTION_RATE = 0.6;

export function needsAttention(rate: number | null): boolean {
  return rate !== null && !Number.isNaN(rate) && rate < ATTENTION_RATE;
}

export type Outcome = "full" | "partial" | "zero" | "blank" | "pending";
export const OUTCOMES: readonly Outcome[] = ["full", "partial", "zero", "blank", "pending"];

export function outcomeOf(cell: ResultsCell | undefined, coding: boolean): Outcome {
  if (!cell?.answered) return "blank";
  if (coding) {
    if (cell.pending) return "pending";
    if (cell.status === "AC") return "full";
    return (cell.score ?? 0) > 0 ? "partial" : "zero";
  }
  if (cell.score === null) return "pending";
  if (cell.score <= 0) return "zero";
  return cell.max > 0 && cell.score >= cell.max ? "full" : "partial";
}

const isCoding = (data: ResultsData) => data.questions.some((question) => question.kind === "coding");

/** How many students reached each outcome on one question. */
export function composition(question: ResultsQuestion, data: ResultsData): Record<Outcome, number> {
  const counts: Record<Outcome, number> = { full: 0, partial: 0, zero: 0, blank: 0, pending: 0 };
  const coding = isCoding(data);
  for (const student of data.students) counts[outcomeOf(data.cells.get(cellKey(question.id, student.id)), coding)] += 1;
  return counts;
}

export function studentOutcomes(studentId: string, data: ResultsData): Outcome[] {
  const coding = isCoding(data);
  return data.questions.map((question) => outcomeOf(data.cells.get(cellKey(question.id, studentId)), coding));
}

export function studentRate(total: number | null, maxTotal: number): number | null {
  return total === null || maxTotal <= 0 ? null : total / maxTotal;
}

/** Column and height of each item when they are stacked low to high in columns `step` wide; 100% stays in the last column. */
export function stackColumns(items: { id: string; rate: number }[], step: number): Map<string, { column: number; level: number }> {
  const last = Math.round(1 / step) - 1;
  const heights = new Map<number, number>();
  const placed = new Map<string, { column: number; level: number }>();
  for (const item of [...items].sort((a, b) => a.rate - b.rate)) {
    const column = Math.max(0, Math.min(last, Math.floor(item.rate / step + 1e-9)));
    const level = heights.get(column) ?? 0;
    heights.set(column, level + 1);
    placed.set(item.id, { column, level });
  }
  return placed;
}

/** A question worth at least twice the paper's median points takes two tiles' width. */
export function tileSpan(maxScore: number, scores: number[]): 1 | 2 {
  const sorted = [...scores].sort((a, b) => a - b);
  if (!sorted.length) return 1;
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return median > 0 && maxScore >= median * 2 ? 2 : 1;
}

export type GradeBand = "low" | "mid" | "pass" | "high";

/** Below 40% is low, up to the pass line is mid, the pass line to 80% passes, 80% and up is high; no rate, no band. */
export function gradeBand(rate: number | null): GradeBand | undefined {
  if (rate === null || Number.isNaN(rate)) return undefined;
  if (rate < 0.4) return "low";
  if (rate < ATTENTION_RATE) return "mid";
  if (rate < 0.8) return "pass";
  return "high";
}

export type RateTone = "low" | "mid" | "high";

/** Below the attention line needs a look, 80% and up went well. */
export function rateTone(rate: number | null): RateTone | undefined {
  if (rate === null || Number.isNaN(rate)) return undefined;
  if (rate < ATTENTION_RATE) return "low";
  if (rate < 0.8) return "mid";
  return "high";
}

/** Lowest totals first, so the students who need a look lead; students without a total go last. */
export function sortStudents<T extends Pick<ResultsStudent, "total">>(students: T[]): T[] {
  return students
    .map((student, index) => ({ student, index }))
    .sort((a, b) => {
      const x = a.student.total, y = b.student.total;
      if (x === null || y === null) return x === y ? a.index - b.index : x === null ? 1 : -1;
      return x - y || a.index - b.index;
    })
    .map(({ student }) => student);
}

export function formatBandLabel(rangeLabel: string): string {
  return rangeLabel.replaceAll("%", "").replace("-", "–");
}

/** One-line preview text: code fences dropped, whitespace collapsed, code itself kept. */
export const previewText = (markdown: string) => markdown.replace(/```[\w-]*|~~~[\w-]*/g, " ").replace(/\s+/g, " ").trim();

export const isScored = (question: ResultsQuestion) => question.counted && question.average !== null && question.rate !== null;

type ColumnSizes = { preferred: number; minimum: number; narrowest: number };

/**
 * Question column widths that fit `available` pixels: equal columns, or grown and shrunk by points.
 * Columns never pass the preferred width nor drop below the minimum; `overflow` says the table must still scroll sideways.
 */
export function fitColumnWidths(questions: { id: string; maxScore: number }[], available: number, weighed: boolean, sizes: ColumnSizes) {
  const mean = questions.reduce((sum, question) => sum + question.maxScore, 0) / Math.max(1, questions.length);
  const weight = (maxScore: number) => (weighed && mean > 0 ? maxScore / mean : 1);
  const total = questions.reduce((sum, question) => sum + weight(question.maxScore), 0);
  const base = available > 0 && total > 0 ? Math.min(sizes.preferred, available / total) : sizes.preferred;
  const floor = weighed ? sizes.narrowest : sizes.minimum;
  const widths = new Map(questions.map((question) => [question.id, Math.max(floor, Math.floor(base * weight(question.maxScore)))]));
  const used = [...widths.values()].reduce((sum, width) => sum + width, 0);
  return { widths, overflow: available > 0 && used > available };
}

/**
 * A student's share of the points per question kind, kinds in paper order. A blank answer counts as nothing;
 * answers still to grade and questions that do not count are left out, and a kind with nothing left is skipped.
 */
export function kindRates(studentId: string, data: ResultsData): { kind: ResultsKind; rate: number }[] {
  const sums = new Map<ResultsKind, { score: number; max: number }>();
  for (const question of data.questions) {
    if (!question.counted) continue;
    const cell = data.cells.get(cellKey(question.id, studentId));
    if (cell?.answered && cell.score === null) continue;
    const sum = sums.get(question.kind) ?? { score: 0, max: 0 };
    sum.score += cell?.answered ? (cell.score as number) : 0;
    sum.max += question.maxScore;
    sums.set(question.kind, sum);
  }
  return [...sums].filter(([, sum]) => sum.max > 0).map(([kind, sum]) => ({ kind, rate: sum.score / sum.max }));
}
