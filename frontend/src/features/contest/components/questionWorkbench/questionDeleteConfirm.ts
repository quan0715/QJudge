import type { TFunction } from "i18next";

/** What a delete would also remove: paper answers or coding submissions. */
export interface QuestionDeleteImpact {
  count: number;
  unit: "answers" | "submissions";
}

/** The one delete confirmation every question type asks with. */
export function buildQuestionDeleteConfirm(t: TFunction, { count, unit }: QuestionDeleteImpact) {
  const body =
    count > 0
      ? unit === "submissions"
        ? t("workbench.edit.deleteSubmittedConfirm", "已有 {{count}} 份提交，刪除後會一併移除。", { count })
        : t("workbench.edit.deleteAnsweredConfirm", "已有 {{count}} 份作答，刪除後會一併移除。", { count })
      : t("workbench.edit.deleteConfirm", "確定刪除選取的題目或題組？");
  return {
    title: t("workbench.edit.deleteQuestion", "刪除這題"),
    body,
    danger: true,
    confirmLabel: t("workbench.edit.delete", "刪除"),
    cancelLabel: t("workbench.edit.cancel", "取消"),
  };
}
