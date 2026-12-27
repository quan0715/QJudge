import type { ExamQuestion, ExamQuestionType } from "@/core/entities/contest.entity";
import {
  buildPayload,
  isChoiceType,
  toFormState,
  type QuestionFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { labelForContestProblemOrder } from "@/features/contest/domain/contestProblemOrderLabel";
import type { ExamQuestionUpsertPayload } from "@/infrastructure/api/repositories";
import { BLOCK_FORM_KEYS, sameValue, type ProposalBlock } from "./proposals";

const BLOCKS = Object.keys(BLOCK_FORM_KEYS) as ProposalBlock[];

/** A question being edited: what the server holds, and what is on screen. */
export interface QuestionEdit {
  stored: ExamQuestion;
  form: QuestionFormState;
  /** It met another change: it is not saved by itself until the teacher goes on with it. */
  isHeld?: boolean;
}

export type QuestionFields = Partial<ExamQuestionUpsertPayload>;

const STORED_KEYS: Record<ProposalBlock, readonly (keyof ExamQuestion)[]> = {
  score: ["score"],
  prompt: ["prompt"],
  answer: ["questionType", "options", "correctAnswer", "answerFormat", "referenceAnswerDocument"],
  explanation: ["explanation", "explanationDocument"],
};

function savedFields(form: QuestionFormState): QuestionFields {
  const payload = buildPayload(form);
  return { ...payload, correct_answer: payload.correct_answer ?? null };
}

/** The fields whose value on screen is not what the server holds. */
export function changedFields({ stored, form }: QuestionEdit): QuestionFields {
  const before = savedFields(toFormState(stored));
  return Object.fromEntries(
    Object.entries(savedFields(form)).filter(
      ([name, value]) => !sameValue(before[name as keyof QuestionFields], value),
    ),
  );
}

export const isUnsaved = (edit: QuestionEdit): boolean => Object.keys(changedFields(edit)).length > 0;

/**
 * What to send. An answer is a position in the options, so before students
 * answer the three go together: one of them alone can turn a different option
 * into the right one. Afterwards the server only takes what really changed.
 */
export function fieldsToSave(edit: QuestionEdit, answered: boolean): QuestionFields {
  const changed = changedFields(edit);
  const { questionType, answerFormat } = edit.form;
  // A document question keeps a plain answer that this form cannot send.
  const hasHiddenAnswer = !isChoiceType(questionType) && answerFormat === "open_document";
  if (answered || hasHiddenAnswer) return changed;
  if (!("question_type" in changed || "options" in changed || "correct_answer" in changed)) return changed;
  const { question_type, options, correct_answer } = savedFields(edit.form);
  return { ...changed, question_type, options, correct_answer };
}

/**
 * The edit once `sent` is stored. What the server returns beyond that was
 * changed by somebody else, and `rebaseEdit` can tell the two apart.
 */
export function withSaved({ stored, form }: QuestionEdit, sent: QuestionFields): QuestionEdit {
  const saved: Partial<ExamQuestion> = {
    questionType: sent.question_type,
    prompt: sent.prompt,
    options: sent.options,
    correctAnswer: sent.correct_answer,
    referenceAnswerDocument: sent.reference_answer_document,
    explanation: sent.explanation,
    explanationDocument: sent.explanation_document,
    score: sent.score,
    answerFormat: sent.answer_format,
  };
  const known = Object.fromEntries(Object.entries(saved).filter(([, value]) => value !== undefined));
  return { stored: { ...stored, ...known }, form };
}

const blockOf = (field: string): ProposalBlock =>
  BLOCKS.find((block) => field.startsWith(block)) ?? "answer";

const editedBlocks = (edit: QuestionEdit) => Object.keys(changedFields(edit)).map(blockOf);

/**
 * Moves an edit onto the question as the server holds it now: what was edited
 * stays, the rest follows. `conflict` tells that both changed the same block.
 */
export function rebaseEdit(edit: QuestionEdit, stored: ExamQuestion): { edit: QuestionEdit; conflict: boolean } {
  const arrived = BLOCKS.filter((block) =>
    STORED_KEYS[block].some((key) => !sameValue(edit.stored[key], stored[key])),
  );
  if (arrived.length === 0) return { edit, conflict: false };
  const edited = editedBlocks(edit);
  const followed = arrived.filter((block) => !edited.includes(block));
  const rebased = {
    stored,
    // The same form when nothing in it changed: a new one counts as typing and is saved again.
    form: followed.length > 0 ? { ...edit.form, ...takeBlocks(toFormState(stored), followed) } : edit.form,
  };
  const different = editedBlocks(rebased);
  return {
    edit: rebased,
    conflict: arrived.some((block) => edited.includes(block) && different.includes(block)),
  };
}

export const optionLetter = labelForContestProblemOrder;

/** Positions of the correct options; empty for a written answer. */
export function correctOptions(form: QuestionFormState): string[] {
  if (form.questionType === "multiple_choice") return form.multiAnswerIndexes;
  return isChoiceType(form.questionType) && form.singleAnswerIndex !== "" ? [form.singleAnswerIndex] : [];
}

export const writtenAnswer = (form: QuestionFormState): string =>
  form.questionType === "essay" ? form.essayReferenceAnswer : form.shortAnswer;

/** The current answer as the teacher reads it: option letters or text, "" when unset. */
export const answerSummary = (form: QuestionFormState): string =>
  isChoiceType(form.questionType)
    ? correctOptions(form).map((index) => optionLetter(Number(index))).join(", ")
    : writtenAnswer(form);

/** What a block shows. A form also holds answers of types it no longer has. */
const shownIn = (form: QuestionFormState, block: ProposalBlock): unknown =>
  block === "answer" ? [form.questionType, form.options, answerSummary(form)] : form[block];

export const changedFormBlocks = (before: QuestionFormState, after: QuestionFormState): ProposalBlock[] =>
  BLOCKS.filter((block) => !sameValue(shownIn(before, block), shownIn(after, block)));

export const takeBlocks = (
  form: QuestionFormState,
  blocks: readonly ProposalBlock[],
): Partial<QuestionFormState> =>
  Object.fromEntries(blocks.flatMap((block) => BLOCK_FORM_KEYS[block]).map((key) => [key, form[key]]));

export function switchQuestionType(form: QuestionFormState, questionType: ExamQuestionType): QuestionFormState {
  const correct = correctOptions(form);
  const written = writtenAnswer(form);
  return {
    ...form,
    questionType,
    singleAnswerIndex: correct[0] ?? "",
    multiAnswerIndexes: correct,
    essayReferenceAnswer: written,
    shortAnswer: written,
  };
}

export function toggleCorrectOption(form: QuestionFormState, index: number): QuestionFormState {
  const option = String(index);
  if (form.questionType !== "multiple_choice") return { ...form, singleAnswerIndex: option };
  const others = form.multiAnswerIndexes.filter((item) => item !== option);
  return {
    ...form,
    multiAnswerIndexes:
      others.length < form.multiAnswerIndexes.length
        ? others
        : [...others, option].sort((left, right) => Number(left) - Number(right)),
  };
}

export function removeOption(form: QuestionFormState, index: number): QuestionFormState {
  const moved = (option: string) => {
    if (option === "" || Number(option) === index) return [];
    return [Number(option) > index ? String(Number(option) - 1) : option];
  };
  return {
    ...form,
    options: form.options.filter((_, position) => position !== index),
    singleAnswerIndex: moved(form.singleAnswerIndex)[0] ?? "",
    multiAnswerIndexes: form.multiAnswerIndexes.flatMap(moved),
  };
}
