import type { TranslatedQuestion } from "./questionTranslation.entity";

export type ExamQuestionType =
  | "true_false"
  | "single_choice"
  | "multiple_choice"
  | "short_answer"
  | "essay";

export type ExamQuestionScorePolicy = "normal" | "excluded" | "full_marks" | "redistribute";

export type ExamQuestionAnswerFormat =
  | "plain_text"
  | "markdown"
  | "markdown_math"
  | "open_document";

export type OpenInlineNode =
  | { type: "text"; text: string }
  | { type: "math"; latex: string };

export type OpenAnswerNode =
  | { type: "paragraph"; format?: undefined; children: OpenInlineNode[] }
  | { type: "paragraph"; format: "code"; children: { type: "text"; text: string }[] };

export interface OpenAnswerDocument {
  version: 1;
  nodes: OpenAnswerNode[];
}

export interface ExamQuestionGroup {
  id: string;
  contestId: string;
  title: string;
  sharedStemMarkdown: string;
  order: number;
  totalScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamQuestion extends TranslatedQuestion {
  /** Read-only question text including shared group instructions for grading. */
  gradingPrompt?: string;
  id: string;
  contestId: string;
  questionType: ExamQuestionType;
  prompt: string;
  options: string[];
  correctAnswer?: unknown;
  referenceAnswerDocument?: OpenAnswerDocument | null;
  explanation: string;
  explanationDocument?: OpenAnswerDocument | null;
  score: number;
  effectiveMaxScore?: number;
  scorePolicy?: ExamQuestionScorePolicy;
  scorePolicyConfig?: { redistributeTo?: string[] } | null;
  order: number;
  groupId?: string | null;
  expandQuestionNumbers?: boolean;
  orderInGroup?: number | null;
  answerFormat?: ExamQuestionAnswerFormat;
  sourceBank?: {
    id: string;
    name: string;
  } | null;
  sourceQuestionId?: string | null;
  sourceMode?: "manual" | "json" | "copy" | "reference";
  createdAt: string;
  updatedAt: string;
}

export type ExamPaperSection =
  | { kind: "group"; group: ExamQuestionGroup; items: ExamQuestion[] }
  | { kind: "flat"; item: ExamQuestion };

export type ExamPaperBlock =
  | { kind: "question"; id: string; question: ExamQuestion }
  | {
      kind: "group";
      id: string;
      group: ExamQuestionGroup;
      children: ExamQuestion[];
    };

export interface ExamPaper {
  expandQuestionNumbers?: boolean;
  questions: ExamQuestion[];
  groups: ExamQuestionGroup[];
  sections: ExamPaperSection[];
  blocks: ExamPaperBlock[];
}
