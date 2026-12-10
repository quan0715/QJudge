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

/** One column of the score chart: a question or problem, its share of the highest score, and what still needs fixing. */
export interface ScoreBar {
  id: string;
  label: string;
  group: string;
  score: number;
  share: number;
  counted: boolean;
  issues: IssueKind[];
}

export interface ScoreBarGroup {
  key: string;
  first: string;
  last: string;
  count: number;
  score: number;
}

export interface IssueQuestion {
  id: string;
  label: string;
  kinds: IssueKind[];
}

function withShares(bars: Omit<ScoreBar, "share">[]): ScoreBar[] {
  const top = Math.max(0, ...bars.filter((bar) => bar.counted).map((bar) => bar.score));
  return bars.map((bar) => ({ ...bar, share: bar.counted && top > 0 ? bar.score / top : 0 }));
}

export function buildPaperScoreBars(questions: ExamQuestion[], issues: ExamPublishIssueItem[]): ScoreBar[] {
  const sorted = [...questions].sort((a, b) => a.order - b.order);
  const labels = buildPaperQuestionLabels(sorted);
  const kinds = new Map<string, IssueKind[]>();
  for (const issue of issues) {
    const list = kinds.get(issue.questionId) ?? [];
    if (!list.includes(issue.kind)) list.push(issue.kind);
    kinds.set(issue.questionId, list);
  }
  return withShares(sorted.map((question) => {
    const score = question.score ?? 0;
    return {
      id: question.id,
      label: labels.get(question.id)?.label ?? String(question.order + 1),
      group: question.questionType,
      score,
      counted: question.scorePolicy !== "excluded" && score > 0,
      issues: kinds.get(question.id) ?? [],
    };
  }));
}

export function buildCodingScoreBars(problems: ContestProblemSummary[]): ScoreBar[] {
  const sorted = problems
    .map((problem, index) => ({ problem, index }))
    .sort((a, b) => (a.problem.order ?? a.index) - (b.problem.order ?? b.index))
    .map(({ problem }) => problem);
  return withShares(sorted.map((problem) => {
    const raw = problem.difficulty?.toLowerCase();
    const score = problem.maxScore ?? 0;
    return {
      id: problem.id,
      label: problem.label,
      group: raw === "easy" || raw === "medium" || raw === "hard" ? raw : "unset",
      score,
      counted: score > 0,
      issues: [],
    };
  }));
}

export function groupScoreBars(bars: ScoreBar[]): ScoreBarGroup[] {
  const groups: ScoreBarGroup[] = [];
  for (const bar of bars) {
    const last = groups[groups.length - 1];
    const score = bar.counted ? bar.score : 0;
    if (last && last.key === bar.group) {
      last.last = bar.label;
      last.count += 1;
      last.score = roundScore(last.score + score);
    } else {
      groups.push({ key: bar.group, first: bar.label, last: bar.label, count: 1, score: roundScore(score) });
    }
  }
  return groups;
}

export function issueQuestions(bars: ScoreBar[]): IssueQuestion[] {
  return bars.filter((bar) => bar.issues.length > 0).map((bar) => ({ id: bar.id, label: bar.label, kinds: bar.issues }));
}

export type PrepareStepKey = "paper" | "schedule" | "rules" | "publish";
export const PREPARE_STEPS: readonly PrepareStepKey[] = ["paper", "schedule", "rules", "publish"];

export interface PrepareSteps {
  done: Record<PrepareStepKey, boolean>;
  /** The first step still open; none once every step is done. */
  current: PrepareStepKey | null;
}

export function buildPrepareSteps(input: {
  questionCount: number;
  issueCount: number;
  readiness: Pick<PrepareReadiness, "checks">;
  status: ContestStatus;
}): PrepareSteps {
  const done: Record<PrepareStepKey, boolean> = {
    paper: input.questionCount > 0 && input.issueCount === 0,
    schedule: input.readiness.checks.some((check) => check.key === "schedule" && check.tone === "done"),
    rules: true,
    publish: input.status !== "draft",
  };
  return { done, current: PREPARE_STEPS.find((key) => !done[key]) ?? null };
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

/** A published exam can go back to draft only until it starts. */
export function canUnpublish(status: ContestStatus, startTime: string, nowMs: number): boolean {
  const startMs = Date.parse(startTime);
  return status === "published" && Number.isFinite(startMs) && nowMs < startMs;
}
