import type { ContestType, ExamQuestionType } from "@/core/entities/contest.entity";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { isOpenAppeal } from "@/features/contest/domain/gradeAppeals";
import { APPEAL_STATUS } from "@/features/contest/constants/statusTones";
import type { StatusSpec } from "@/shared/ui/kit";
import type { QuestionProgress } from "@/features/contest/screens/settings/grading/gradingTypes";
import { plainPromptPreview } from "../prepare/prepareModel";
import { cellKey, type ResultsData } from "../results/resultsModel";

// Not ai_session_id: the AI chat panel keeps its own session under that name on every page.
const WORKBENCH_PARAM_KEYS = [
  "grading_question",
  "grading_student",
  "ai_grading_question",
] as const;

export function isGradeWorkbenchMode(params: URLSearchParams, contestType: ContestType): boolean {
  if (contestType !== "paper_exam") return false;
  if (params.get("mode") === "work") return true;
  return WORKBENCH_PARAM_KEYS.some((key) => Boolean(params.get(key)));
}

export type QuestionGradeBucket =
  | "autoGraded"
  | "manualDone"
  | "manualPending"
  | "disputed";

/** Each question's grading state on the shared palette: graded is settled, grading underway in progress, an appeal waiting asks for action. */
export const GRADE_BUCKET_STATUS: Record<QuestionGradeBucket, StatusSpec> = {
  autoGraded: { tone: "success" },
  manualDone: { tone: "success" },
  manualPending: { tone: "accent" },
  disputed: APPEAL_STATUS.awaitingStaff,
};

export interface QuestionBreakdown {
  total: number;
  autoGraded: number;
  manualDone: number;
  manualPending: number;
  disputed: number;
}

export interface PaperGradeQuestionRow {
  questionId: string;
  label: string;
  questionType: ExamQuestionType;
  promptPreview: string;
  isObjective: boolean;
  maxScore: number;
  totalAnswers: number;
  gradedCount: number;
  pendingCount: number;
  progressPercent: number;
  awaitingAppeals: number;
  bucket: QuestionGradeBucket;
}

export interface PaperGradeOverview {
  autoQuestionCount: number;
  manualQuestionCount: number;
  totalManualAnswers: number;
  gradedManualAnswers: number;
  pendingManualAnswers: number;
  completionPercent: number | null;
  awaitingAppeals: number;
  appealsByQuestion: Map<string, number>;
  nextPendingQuestionId: string | null;
  questionBreakdown: QuestionBreakdown;
  rows: PaperGradeQuestionRow[];
}

export function buildPaperGradeOverview(
  questions: readonly QuestionProgress[],
  appeals: readonly GradeAppeal[] = [],
): PaperGradeOverview {
  const appealsByQuestion = new Map<string, number>();
  let awaitingAppeals = 0;
  let firstAppealQuestionId: string | null = null;

  for (const appeal of appeals) {
    if (!isOpenAppeal(appeal)) continue;
    awaitingAppeals += 1;
    if (!firstAppealQuestionId) firstAppealQuestionId = appeal.question_id;
    appealsByQuestion.set(
      appeal.question_id,
      (appealsByQuestion.get(appeal.question_id) ?? 0) + 1,
    );
  }

  let autoQuestionCount = 0;
  let manualQuestionCount = 0;
  let totalManualAnswers = 0;
  let gradedManualAnswers = 0;
  let firstPendingManualId: string | null = null;
  let firstManualId: string | null = null;
  const questionBreakdown: QuestionBreakdown = {
    total: questions.length,
    autoGraded: 0,
    manualDone: 0,
    manualPending: 0,
    disputed: 0,
  };

  const rows: PaperGradeQuestionRow[] = questions.map((question) => {
    const pendingCount = Math.max(0, question.totalAnswers - question.gradedCount);
    const questionAppeals = appealsByQuestion.get(question.questionId) ?? 0;

    if (question.isObjective) {
      autoQuestionCount += 1;
    } else {
      manualQuestionCount += 1;
      totalManualAnswers += question.totalAnswers;
      gradedManualAnswers += question.gradedCount;
      if (!firstManualId) firstManualId = question.questionId;
      if (pendingCount > 0 && !firstPendingManualId) {
        firstPendingManualId = question.questionId;
      }
    }

    let bucket: QuestionGradeBucket;
    if (questionAppeals > 0) {
      bucket = "disputed";
    } else if (question.isObjective) {
      bucket = "autoGraded";
    } else if (pendingCount > 0) {
      bucket = "manualPending";
    } else {
      bucket = "manualDone";
    }
    questionBreakdown[bucket] += 1;

    return {
      questionId: question.questionId,
      label: question.questionLabel || String(question.questionIndex),
      questionType: question.questionType,
      promptPreview: plainPromptPreview(question.prompt),
      isObjective: question.isObjective,
      maxScore: question.effectiveMaxScore ?? question.maxScore,
      totalAnswers: question.totalAnswers,
      gradedCount: question.gradedCount,
      pendingCount,
      progressPercent: question.progressPercent,
      awaitingAppeals: questionAppeals,
      bucket,
    };
  });

  const pendingManualAnswers = Math.max(0, totalManualAnswers - gradedManualAnswers);
  const rawCompletionPercent =
    totalManualAnswers > 0 ? Math.round((gradedManualAnswers / totalManualAnswers) * 100) : null;
  // Never display 100% while any manual answer remains ungraded (e.g. 747 / 749 = 99.73%).
  const completionPercent =
    rawCompletionPercent === null
      ? null
      : pendingManualAnswers > 0
        ? Math.min(99, rawCompletionPercent)
        : rawCompletionPercent;

  return {
    autoQuestionCount,
    manualQuestionCount,
    totalManualAnswers,
    gradedManualAnswers,
    pendingManualAnswers,
    completionPercent,
    awaitingAppeals,
    appealsByQuestion,
    nextPendingQuestionId:
      firstPendingManualId ?? firstAppealQuestionId ?? firstManualId ?? questions[0]?.questionId ?? null,
    questionBreakdown,
    rows,
  };
}

export interface CodingGradeProblemRow {
  id: string;
  label: string;
  title: string;
  maxScore: number;
  acCount: number;
  attemptedCount: number;
  acRate: number | null;
}

export interface CodingGradeOverview {
  totalSubmissions: number;
  submittedStudents: number;
  totalStudents: number;
  problems: CodingGradeProblemRow[];
}

export function buildCodingGradeOverview(data: ResultsData): CodingGradeOverview {
  let totalSubmissions = 0;
  let submittedStudents = 0;

  for (const student of data.students) {
    totalSubmissions += student.submissions ?? 0;
    if ((student.submissions ?? 0) > 0 || (student.solved ?? 0) > 0) {
      submittedStudents += 1;
    }
  }

  const problems: CodingGradeProblemRow[] = data.questions.map((question) => {
    let attemptedCount = 0;
    let acCount = 0;

    for (const student of data.students) {
      const cell = data.cells.get(cellKey(question.id, student.id));
      if (!cell || !cell.answered) continue;
      attemptedCount += 1;
      const isAc =
        cell.status === "AC" ||
        (!cell.status && !cell.pending && cell.max > 0 && (cell.score ?? -1) >= cell.max);
      if (isAc) acCount += 1;
    }

    return {
      id: question.id,
      label: question.label,
      title: question.prompt,
      maxScore: question.maxScore,
      acCount,
      attemptedCount,
      acRate: attemptedCount > 0 ? Math.round((acCount / attemptedCount) * 100) : null,
    };
  });

  return {
    totalSubmissions,
    submittedStudents,
    totalStudents: data.students.length,
    problems,
  };
}
