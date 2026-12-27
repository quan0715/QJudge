import type { ReactNode } from "react";

export type QuestionEditorTabId = "content" | "translation" | "grading" | "domains" | "settings" | "preview";

export interface QuestionEditorTab {
  id: QuestionEditorTabId;
  label?: string;
  content: ReactNode;
}

export const QUESTION_EDITOR_TAB_ORDER: QuestionEditorTabId[] = [
  "content",
  "translation",
  "grading",
  "domains",
  "settings",
  "preview",
];

export function isQuestionEditorTabId(value: string | null): value is QuestionEditorTabId {
  return value != null && (QUESTION_EDITOR_TAB_ORDER as string[]).includes(value);
}
