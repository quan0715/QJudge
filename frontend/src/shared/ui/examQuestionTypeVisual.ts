import type { ComponentType } from "react";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import { QUESTION_KIND_ICON } from "./questionType";

/** @deprecated Show question kinds with `QuestionType` from "@/shared/ui/questionType"; this re-export only serves code not yet moved. */
export const EXAM_QUESTION_TYPE_ICON: Record<ExamQuestionType, ComponentType<{ size?: number; className?: string }>> = {
  single_choice: QUESTION_KIND_ICON.single_choice,
  multiple_choice: QUESTION_KIND_ICON.multiple_choice,
  true_false: QUESTION_KIND_ICON.true_false,
  short_answer: QUESTION_KIND_ICON.short_answer,
  essay: QUESTION_KIND_ICON.essay,
};

export const EXAM_QUESTION_TYPE_TAG_COLOR: Record<ExamQuestionType, string> = {
  true_false: "teal",
  single_choice: "blue",
  multiple_choice: "purple",
  short_answer: "cyan",
  essay: "magenta",
};
