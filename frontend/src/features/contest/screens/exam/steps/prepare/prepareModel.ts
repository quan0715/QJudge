import type {
  ContestProblemSummary,
  ContestStatus,
  ContestType,
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import { computeExamDurationMinutes } from "@/features/contest/domain/examPublishConfig";
import type { ExamPublishIssueItem } from "@/features/contest/domain/examPublishIssues";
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
