import type {
  ContestProblemSummary,
  ContestStatus,
  ContestType,
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import { computeExamDurationMinutes } from "@/features/contest/domain/examPublishConfig";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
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

const AUTO_GRADED_TYPES = new Set<ExamQuestionType>([
  "single_choice",
  "multiple_choice",
  "true_false",
]);

export interface PaperQuestionOverviewRow {
  id: string;
  label: string;
  questionType: ExamQuestionType;
  isAutoGraded: boolean;
  promptPreview: string;
  score: number;
  issueKind?: ExamPublishIssueItem["kind"];
}

export interface PaperQuestionOverview {
  autoGradedCount: number;
  manualGradedCount: number;
  groupCount: number;
  averageScore: number;
  issueCount: number;
  rows: PaperQuestionOverviewRow[];
}

export interface CodingProblemOverviewRow {
  id: string;
  problemId: string;
  label: string;
  title: string;
  maxScore: number;
  difficulty?: ContestProblemSummary["difficulty"];
  fromBank: boolean;
}

export interface CodingProblemOverview {
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  unsetCount: number;
  bankImportedCount: number;
  averageScore: number;
  rows: CodingProblemOverviewRow[];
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

export function buildPaperQuestionOverview(
  questions: readonly ExamQuestion[],
  issues: readonly ExamPublishIssueItem[] = [],
): PaperQuestionOverview {
  const ordered = [...questions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const labels = buildPaperQuestionLabels(ordered);
  const issueByQuestion = new Map<string, ExamPublishIssueItem["kind"]>();
  for (const issue of issues) {
    if (!issueByQuestion.has(issue.questionId)) {
      issueByQuestion.set(issue.questionId, issue.kind);
    }
  }

  let autoGradedCount = 0;
  let manualGradedCount = 0;
  let totalScore = 0;
  const groups = new Set<string>();

  const rows: PaperQuestionOverviewRow[] = ordered.map((question, index) => {
    const isAutoGraded = AUTO_GRADED_TYPES.has(question.questionType);
    if (isAutoGraded) {
      autoGradedCount += 1;
    } else {
      manualGradedCount += 1;
    }
    if (question.groupId) {
      groups.add(question.groupId);
    }
    const score = roundScore(question.score ?? 0);
    totalScore += score;

    return {
      id: question.id,
      label: labels.get(question.id)?.label ?? String(index + 1),
      questionType: question.questionType,
      isAutoGraded,
      promptPreview: plainPromptPreview(question.prompt ?? ""),
      score,
      issueKind: issueByQuestion.get(question.id),
    };
  });

  return {
    autoGradedCount,
    manualGradedCount,
    groupCount: groups.size,
    averageScore: ordered.length > 0 ? roundScore(totalScore / ordered.length) : 0,
    issueCount: issues.length,
    rows,
  };
}

export function buildCodingProblemOverview(
  problems: readonly ContestProblemSummary[],
): CodingProblemOverview {
  const ordered = [...problems].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  let easyCount = 0;
  let mediumCount = 0;
  let hardCount = 0;
  let unsetCount = 0;
  let bankImportedCount = 0;
  let totalScore = 0;

  const rows: CodingProblemOverviewRow[] = ordered.map((problem, index) => {
    const raw = problem.difficulty?.toLowerCase();
    if (raw === "easy") easyCount += 1;
    else if (raw === "medium") mediumCount += 1;
    else if (raw === "hard") hardCount += 1;
    else unsetCount += 1;

    const fromBank = Boolean(problem.sourceBank);
    if (fromBank) bankImportedCount += 1;

    const maxScore = roundScore(problem.maxScore ?? 0);
    totalScore += maxScore;

    return {
      id: problem.id,
      problemId: problem.problemId,
      label: problem.label || String.fromCharCode(65 + index),
      title: problem.title,
      maxScore,
      difficulty: problem.difficulty,
      fromBank,
    };
  });

  return {
    easyCount,
    mediumCount,
    hardCount,
    unsetCount,
    bankImportedCount,
    averageScore: ordered.length > 0 ? roundScore(totalScore / ordered.length) : 0,
    rows,
  };
}
