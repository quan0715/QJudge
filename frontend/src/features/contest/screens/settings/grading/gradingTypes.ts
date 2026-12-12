/** Shared types for the exam grading system. */

import type {
  ExamQuestionAnswerFormat,
  ExamQuestionScorePolicy,
  ExamQuestionType,
  OpenAnswerDocument,
} from "@/core/entities/contest.entity";

/** Whether a question type requires manual grading. */
export const isSubjectiveType = (t: ExamQuestionType): boolean =>
  t === "short_answer" || t === "essay";

/** A single student answer row used across all tabs. */
export interface GradingAnswerRow {
  id: string;
  studentId: string;
  studentUsername: string;
  studentDisplayName: string;
  questionId: string;
  questionGroupId?: string | null;
  questionLabel?: string;
  questionIndex: number; // 1-based
  questionPrompt: string;
  questionExplanation?: string;
  questionExplanationDocument?: OpenAnswerDocument | null;
  questionType: ExamQuestionType;
  answerFormat?: ExamQuestionAnswerFormat;
  questionOptions: string[];
  maxScore: number;
  /** Effective max score after redistribution (may differ from maxScore). */
  effectiveMaxScore?: number;
  /** Score policy for this question. */
  scorePolicy?: ExamQuestionScorePolicy;
  answerContent: Record<string, unknown>;
  /** null = not graded */
  score: number | null;
  feedback: string;
  gradedBy: string | null;
  gradedAt: string | null;
  isAutoGraded: boolean;
  /** Current grade matches a persisted AI batch receipt, independent of viewer. */
  isAiGraded?: boolean;
  /** Correct answer for objective questions; null for subjective. */
  correctAnswer: unknown;
  referenceAnswerDocument?: OpenAnswerDocument | null;
  /** True if this is a placeholder row for a student who didn't submit. */
  isAbsent?: boolean;
}

/** Per-question progress stats. */
export interface QuestionProgress {
  gradingPrompt?: string;
  questionId: string;
  questionLabel?: string;
  questionIndex: number;
  questionType: ExamQuestionType;
  prompt: string;
  explanation?: string;
  correctAnswer?: unknown;
  averageScore?: number;
  maxScore: number;
  /** Effective max score after redistribution (may differ from maxScore). */
  effectiveMaxScore?: number;
  /** Score policy config (e.g. redistribute_to target IDs). */
  scorePolicyConfig?: { redistributeTo?: string[] } | null;
  totalAnswers: number;
  gradedCount: number;
  /** 0–100 */
  progressPercent: number;
  isObjective: boolean;
  /** Score policy: normal | excluded | full_marks | redistribute */
  scorePolicy?: ExamQuestionScorePolicy;
}
