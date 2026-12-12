import type {
  ContestProblemSummary,
  ContestStatus,
  ContestType,
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import { computeExamDurationMinutes } from "@/features/contest/domain/examPublishConfig";
import type { ExamPublishIssueItem, ExamPublishIssueKind } from "@/features/contest/domain/examPublishIssues";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import { roundScore } from "@/shared/utils/scoreFormat";

export type PrepareCheckKey = "schedule" | "questions" | "issues";

export interface PrepareCheckItem {
  key: PrepareCheckKey;
  tone: "done" | "warning" | "blocking";
  count?: number;
  firstIssueQuestionId?: string;
}

export interface PrepareReadiness {
  checks: PrepareCheckItem[];
  readyCount: number;
  totalCount: number;
  canPublish: boolean;
  durationMinutes: number | null;
  endsInPast: boolean;
}

export interface PrepareBreakdownPart {
  key: string;
  count: number;
}

export interface PrepareBreakdown {
  parts: PrepareBreakdownPart[];
  count: number;
  totalScore: number;
}

const PAPER_TYPE_ORDER: readonly ExamQuestionType[] = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "essay",
];

const CODING_DIFFICULTY_ORDER = ["easy", "medium", "hard", "unset"] as const;

export function buildPrepareReadiness(input: {
  contestType: ContestType;
  startTime: string;
  endTime: string;
  status: ContestStatus;
  questionCount: number;
  issues: ExamPublishIssueItem[] | null;
  nowMs?: number;
}): PrepareReadiness {
  const nowMs = input.nowMs ?? Date.now();
  const durationMinutes = computeExamDurationMinutes(input.startTime, input.endTime);
  const canPublish = durationMinutes !== null && durationMinutes > 0;
  const endMs = Date.parse(input.endTime);
  const endsInPast = input.status === "draft" && Number.isFinite(endMs) && endMs < nowMs;

  const checks: PrepareCheckItem[] = [
    {
      key: "schedule",
      tone: !canPublish ? "blocking" : endsInPast ? "warning" : "done",
    },
    {
      key: "questions",
      tone: input.questionCount > 0 ? "done" : "warning",
      count: input.questionCount,
    },
  ];

  if (input.contestType === "paper_exam" && input.questionCount > 0 && input.issues !== null) {
    checks.push({
      key: "issues",
      tone: input.issues.length === 0 ? "done" : "warning",
      count: input.issues.length,
      firstIssueQuestionId: input.issues[0]?.questionId,
    });
  }

  return {
    checks,
    readyCount: checks.filter((item) => item.tone === "done").length,
    totalCount: checks.length,
    canPublish,
    durationMinutes,
    endsInPast,
  };
}

export interface TicketEndpoint {
  time: string;
  date: string;
  weekday: string;
}

export function formatTicketEndpoint(
  iso: string | undefined,
  locale = "zh-TW",
): TicketEndpoint | null {
  if (!iso) return null;
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  const date = `${dateObj.getFullYear()}/${pad(dateObj.getMonth() + 1)}/${pad(dateObj.getDate())}`;
  let weekday = "";
  try {
    weekday = new Intl.DateTimeFormat(locale || "zh-TW", { weekday: "short" }).format(dateObj);
  } catch {
    weekday = "";
  }
  return { time, date, weekday };
}

export function buildPaperBreakdown(questions: ExamQuestion[]): PrepareBreakdown {
  const counts = new Map<ExamQuestionType, number>();
  let totalScore = 0;

  for (const question of questions) {
    counts.set(question.questionType, (counts.get(question.questionType) ?? 0) + 1);
    if (question.scorePolicy !== "excluded") {
      totalScore += question.score ?? 0;
    }
  }

  return {
    parts: PAPER_TYPE_ORDER.map((type) => ({ key: type, count: counts.get(type) ?? 0 })).filter(
      (part) => part.count > 0,
    ),
    count: questions.length,
    totalScore: roundScore(totalScore),
  };
}

export function buildCodingBreakdown(problems: ContestProblemSummary[]): PrepareBreakdown {
  const counts = new Map<(typeof CODING_DIFFICULTY_ORDER)[number], number>();
  let totalScore = 0;

  for (const problem of problems) {
    const raw = problem.difficulty?.toLowerCase();
    const bucket =
      raw === "easy" || raw === "medium" || raw === "hard" ? raw : "unset";
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    totalScore += problem.maxScore ?? 0;
  }

  return {
    parts: CODING_DIFFICULTY_ORDER.map((key) => ({ key, count: counts.get(key) ?? 0 })).filter(
      (part) => part.count > 0,
    ),
    count: problems.length,
    totalScore: roundScore(totalScore),
  };
}

export function plainPromptPreview(prompt: string, maxLength = 72): string {
  const cleaned = prompt
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[`*_#>~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export type IssueKind = ExamPublishIssueKind;

/** One tile of the paper: a question or problem, its type or difficulty, its score, and what still needs fixing. */
export interface PaperTile {
  id: string;
  label: string;
  /** The question's prompt, first line, or the problem's title. */
  title: string;
  group: string;
  score: number;
  counted: boolean;
  issues: IssueKind[];
}

export interface IssueQuestion {
  id: string;
  label: string;
  kinds: IssueKind[];
}

export function buildPaperTiles(questions: ExamQuestion[], issues: ExamPublishIssueItem[]): PaperTile[] {
  const sorted = [...questions].sort((a, b) => a.order - b.order);
  const labels = buildPaperQuestionLabels(sorted);
  const kinds = new Map<string, IssueKind[]>();
  for (const issue of issues) {
    const list = kinds.get(issue.questionId) ?? [];
    if (!list.includes(issue.kind)) list.push(issue.kind);
    kinds.set(issue.questionId, list);
  }
  return sorted.map((question) => {
    const score = question.score ?? 0;
    return {
      id: question.id,
      label: labels.get(question.id)?.label ?? String(question.order + 1),
      title: plainPromptPreview(question.prompt ?? ""),
      group: question.questionType,
      score,
      counted: question.scorePolicy !== "excluded" && score > 0,
      issues: kinds.get(question.id) ?? [],
    };
  });
}

export function buildCodingTiles(problems: ContestProblemSummary[]): PaperTile[] {
  const sorted = problems
    .map((problem, index) => ({ problem, index }))
    .sort((a, b) => (a.problem.order ?? a.index) - (b.problem.order ?? b.index))
    .map(({ problem }) => problem);
  return sorted.map((problem) => {
    const raw = problem.difficulty?.toLowerCase();
    const score = problem.maxScore ?? 0;
    return {
      id: problem.id,
      label: problem.label,
      title: problem.title ?? "",
      group: raw === "easy" || raw === "medium" || raw === "hard" ? raw : "unset",
      score,
      counted: score > 0,
      issues: [],
    };
  });
}

export function issueQuestions(tiles: PaperTile[]): IssueQuestion[] {
  return tiles.filter((tile) => tile.issues.length > 0).map((tile) => ({ id: tile.id, label: tile.label, kinds: tile.issues }));
}

export function startCountdown(
  startTime: string,
  nowMs: number,
): { days: number; hours: number; minutes: number } | null {
  const startMs = Date.parse(startTime);
  if (!Number.isFinite(startMs) || startMs <= nowMs) return null;
  const minutesLeft = Math.floor((startMs - nowMs) / 60_000);
  return {
    days: Math.floor(minutesLeft / 1440),
    hours: Math.floor((minutesLeft % 1440) / 60),
    minutes: minutesLeft % 60,
  };
}

type TimeLeft = { days: number; hours: number; minutes: number };

function timeLeft(fromMs: number, toMs: number): TimeLeft {
  const minutesLeft = Math.floor((toMs - fromMs) / 60_000);
  return { days: Math.floor(minutesLeft / 1440), hours: Math.floor((minutesLeft % 1440) / 60), minutes: minutesLeft % 60 };
}

/** Where the exam stands as a whole: a draft and what it still lacks, or a published exam before, during or after its window. */
export type PrepareStage =
  | { kind: "draft"; blocker: "questions" | "issues" | "schedule" | null; count: number }
  | { kind: "scheduled"; left: TimeLeft }
  | { kind: "running"; left: TimeLeft }
  | { kind: "open"; left: TimeLeft }
  | { kind: "entryClosed"; finish: number }
  | { kind: "ended" };

export function buildPrepareStage(input: {
  individualMinutes?: number;
  status: ContestStatus;
  startTime: string;
  endTime: string;
  questionCount: number;
  issueCount: number;
  canPublish: boolean;
  nowMs: number;
}): PrepareStage {
  if (input.status === "draft") {
    if (input.questionCount === 0) return { kind: "draft", blocker: "questions", count: 0 };
    if (input.issueCount > 0) return { kind: "draft", blocker: "issues", count: input.issueCount };
    return { kind: "draft", blocker: input.canPublish ? null : "schedule", count: 0 };
  }
  const startMs = Date.parse(input.startTime);
  const endMs = Date.parse(input.endTime);
  if (Number.isFinite(startMs) && input.nowMs < startMs) return { kind: "scheduled", left: timeLeft(input.nowMs, startMs) };
  if (input.individualMinutes && Number.isFinite(endMs)) {
    if (input.nowMs < endMs) return { kind: "open", left: timeLeft(input.nowMs, endMs) };
    const finish = endMs + input.individualMinutes * 60_000;
    if (input.nowMs < finish) return { kind: "entryClosed", finish };
  }
  if (Number.isFinite(endMs) && input.nowMs < endMs) return { kind: "running", left: timeLeft(input.nowMs, endMs) };
  return { kind: "ended" };
}


/** A published exam can go back to draft only until it starts. */
export function canUnpublish(status: ContestStatus, startTime: string, nowMs: number): boolean {
  const startMs = Date.parse(startTime);
  return status === "published" && Number.isFinite(startMs) && nowMs < startMs;
}

/** A block of the prepare page, opened one at a time to edit in place. */
/** The start as one short line, "12/16（週三）15:58", for sentences that name when the exam opens; empty when unset. */
export function formatStartLine(iso: string | undefined, locale = "zh-TW"): string {
  const start = formatTicketEndpoint(iso, locale);
  if (!start) return "";
  return start.date.slice(5) + (start.weekday ? "（" + start.weekday + "）" : " ") + start.time;
}

export const PREPARE_TABS = ["settings", "paper", "publish"] as const;
export type PrepareTabKey = (typeof PREPARE_TABS)[number];

/** The tab named in the address; anything else opens the exam settings. */
export function parsePrepareTab(value: string | null): PrepareTabKey {
  return PREPARE_TABS.find((key) => key === value) ?? "settings";
}

/** The tab that holds what a draft still lacks. */
export function tabForBlocker(blocker: "questions" | "issues" | "schedule"): PrepareTabKey {
  return blocker === "schedule" ? "settings" : "paper";
}
