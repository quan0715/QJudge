import { DocumentImport } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import { QUESTION_KIND_ICON } from "@/shared/ui/questionType";
import { QUESTION_TYPE_LABELS } from "@/features/contest/constants/examLabels";
import {
  QuestionAddMenu,
  type QuestionAddMenuItem,
} from "@/features/contest/components/questionWorkbench/QuestionAddMenu";

export type AddMenuChoice =
  | { kind: "question"; type: ExamQuestionType }
  | { kind: "group" }
  | { kind: "bank" };

const DEFAULT_HINTS: Record<ExamQuestionType, string> = {
  single_choice: "學生擇一作答・系統自動計分",
  multiple_choice: "學生可複選・系統自動計分",
  true_false: "是非二選一・系統自動計分",
  short_answer: "短句作答・考後對照參考答案批改",
  essay: "申論長文・考後由教師或 AI 輔助批改",
};

export function WorkbenchQuestionTypeMenu({
  onAdd,
  questionsOnly = false,
  label,
  value,
  allowedTypes,
  disabled = false,
  fullWidth = false,
  toolbar = false,
}: {
  onAdd(choice: AddMenuChoice): void;
  questionsOnly?: boolean;
  label?: string;
  value?: ExamQuestionType;
  allowedTypes?: ExamQuestionType[];
  disabled?: boolean;
  fullWidth?: boolean;
  /** The question list's labelled add button, as tall as the bar it sits in. */
  toolbar?: boolean;
}) {
  const { t } = useTranslation("contest");
  const name = (type: ExamQuestionType) =>
    t(`common:questionType.label.${type}`, QUESTION_TYPE_LABELS[type]);

  function menuItems() {
    const types: readonly ExamQuestionType[] = allowedTypes ?? [
      "single_choice",
      "multiple_choice",
      "true_false",
      "short_answer",
      "essay",
    ];

    const items: QuestionAddMenuItem<ExamQuestionType | "group" | "bank">[] = types.map((type) => ({
      id: type,
      label: name(type),
      icon: QUESTION_KIND_ICON[type],
      hint: questionsOnly ? undefined : t(`workbench.edit.typeHints.${type}`, DEFAULT_HINTS[type]),
    }));
    if (!questionsOnly) {
      items.push(
        { id: "group", label: t("workbench.edit.addGroup", "題組"), icon: QUESTION_KIND_ICON.group, divided: true },
        { id: "bank", label: t("workbench.edit.importBank", "從題庫匯入…"), icon: DocumentImport, divided: true },
      );
    }
    return items;
  }

  return (
    <QuestionAddMenu
      label={value ? name(value) : label ?? t("workbench.edit.addQuestion", "新增題目")}
      trigger={toolbar ? "toolbar" : "select"}
      valueIcon={value ? QUESTION_KIND_ICON[value] : undefined}
      fullWidth={fullWidth}
      disabled={disabled}
      items={menuItems}
      onPick={(id) => onAdd(id === "group" || id === "bank" ? { kind: id } : { kind: "question", type: id })}
    />
  );
}
