import type { QuestionField } from "../../domain/findings";
import { isTextField } from "../../hooks/usePanes";

/** Opens a text, or is the text once it is open. */
const TEXT = 'textarea, [contenteditable="true"], [role="button"]';

/** What takes the focus for a field; the first of these that is there. */
const CONTROLS: Record<QuestionField, readonly string[]> = {
  question_type: ["button:enabled"],
  prompt: [TEXT],
  options: [TEXT],
  correct_answer: ["input:checked:enabled", "input:enabled", TEXT],
  explanation: [TEXT],
  score: ["input"],
};

const areaOf = (fields: HTMLElement, field: QuestionField) =>
  fields.querySelector<HTMLElement>(`[data-field="${field}"]`);

/** Focuses a field inside a `QuestionFields`, or its area when nothing in it can be changed. */
export function focusQuestionField(fields: HTMLElement, field: QuestionField): void {
  // A written answer has no options.
  const area = areaOf(fields, field) ?? areaOf(fields, "correct_answer");
  const control = CONTROLS[field]
    .map((selector) => area?.querySelector<HTMLElement>(selector))
    .find((element) => element);
  (control ?? area)?.focus();
}

export function isTypingIn(fields: HTMLElement): boolean {
  return fields.contains(document.activeElement) && (isTextField(document.activeElement) || (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable));
}
