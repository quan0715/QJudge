import { useCallback, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Edit as Pen } from "@popcornt/ui";
import { BooleanIcon, CheckboxIcon, CodeBracketsIcon as Code, Document, GroupObjects, RadioButtonIcon } from "../kit/FormatIcons";
import type { ExamQuestionType } from "@/core/entities/contest.entity";

/** Every kind of question a paper or bank can hold. */
export type QuestionKind = ExamQuestionType | "coding" | "group";

type KindIcon = ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>;

/** The one icon per question kind. */
export const QUESTION_KIND_ICON: Record<QuestionKind, KindIcon> = {
  single_choice: RadioButtonIcon,
  multiple_choice: CheckboxIcon,
  true_false: BooleanIcon,
  short_answer: Pen,
  essay: Document,
  coding: Code,
  group: GroupObjects,
};

/** Plain-text label for a question kind, for selects, summaries and accessible names. */
export function useQuestionTypeLabel() {
  const { t } = useTranslation("common");
  return useCallback((kind: QuestionKind) => t(`questionType.label.${kind}`), [t]);
}
