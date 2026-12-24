import { useCallback, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Edit as Pen } from "@popcornt/ui";
import { BooleanIcon, CheckboxIcon, CodeBracketsIcon as Code, Document, GroupObjects, RadioButtonIcon } from "../kit/FormatIcons";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import styles from "./QuestionType.module.scss";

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

type QuestionTypeProps = {
  type: QuestionKind;
  /** icon-label (default), label alone, or icon alone named by the label. */
  display?: "icon-label" | "label" | "icon";
  size?: 16 | 20;
  /** Icon only: hide it from assistive tech when the surrounding control already names the question. */
  decorative?: boolean;
};

/** How a question's kind is shown everywhere: one icon set, one label source, three densities. */
export function QuestionType({ type, display = "icon-label", size = 16, decorative = false }: QuestionTypeProps) {
  const label = useQuestionTypeLabel()(type);
  const Icon = QUESTION_KIND_ICON[type];
  if (display === "label") return <span className={styles.type}>{label}</span>;
  if (display === "icon") {
    if (decorative) {
      return (
        <span className={styles.type} title={label} aria-hidden="true">
          <Icon size={size} aria-hidden />
        </span>
      );
    }
    return (
      <span className={styles.type} role="img" aria-label={label} title={label}>
        <Icon size={size} aria-hidden />
      </span>
    );
  }
  return (
    <span className={styles.type}>
      <Icon size={size} aria-hidden />
      <span className={styles.label}>{label}</span>
    </span>
  );
}
