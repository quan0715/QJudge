import type { CopilotApprovalRequest } from "@copilot";
import type { ExamQuestion, ExamQuestionType } from "@/core/entities/contest.entity";
import {
  buildPayload,
  getQuestionValidationError,
  isChoiceType,
  toFormState,
  type QuestionFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import {
  classifyLockedQuestionSave,
  type ExistingGradesAction,
} from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";

/** `answer` is the type, the options and the correct answer: they only make sense together. */
export type ProposalBlock = "score" | "prompt" | "answer" | "explanation";

export interface Proposal {
  /** `${actionIndex}`, or `${actionIndex}:${itemIndex}` inside a batch. */
  key: string;
  actionIndex: number;
  kind: "update" | "create" | "delete";
  contestId: string;
  questionId: string | null;
  /** Question fields only. */
  args: Record<string, unknown>;
}

export type PendingRequest =
  | { kind: "workspace"; contestId: string; proposals: Proposal[] }
  | { kind: "card" };

export interface ProposalDraft {
  /** What the teacher sees, and therefore what gets written. */
  form: QuestionFormState;
  skipped: ProposalBlock[];
  verdict: "apply" | "decline" | null;
  gradesAction: ExistingGradesAction | null;
}

export type ProposalError =
  | "invalidScore"
  | "promptRequired"
  | "minOptions"
  | "blankOption"
  | "answerRequired"
  | "gradesActionRequired"
  | "answeredExam"
  | "questionMissing";

const BLOCK_FIELDS = {
  score: ["score"],
  prompt: ["prompt"],
  answer: ["question_type", "options", "correct_answer"],
  explanation: ["explanation"],
} as const satisfies Record<ProposalBlock, readonly string[]>;
const BLOCKS = Object.keys(BLOCK_FIELDS) as ProposalBlock[];
const QUESTION_FIELDS: ReadonlySet<string> = new Set(Object.values(BLOCK_FIELDS).flat());

export const BLOCK_FORM_KEYS: Record<ProposalBlock, readonly (keyof QuestionFormState)[]> = {
  score: ["score"],
  prompt: ["prompt"],
  answer: [
    "questionType",
    "options",
    "singleAnswerIndex",
    "multiAnswerIndexes",
    "essayReferenceAnswer",
    "shortAnswer",
    "answerFormat",
    "referenceAnswerDocument",
  ],
  explanation: ["explanation", "explanationDocument"],
};

const QUESTION_TYPES: ReadonlySet<unknown> = new Set<ExamQuestionType>([
  "true_false",
  "single_choice",
  "multiple_choice",
  "short_answer",
  "essay",
]);

type Fields = Record<string, unknown>;

export const isRecord = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

export const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

// --- Reading the request. Its arguments come from a model and may hold anything. ---

function readField(field: string, value: unknown): unknown {
  switch (field) {
    case "question_type":
      return QUESTION_TYPES.has(value) ? value : undefined;
    case "score":
      // The tool also takes "6"; an edit has to carry a number.
      if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
      return typeof value === "number" && Number.isFinite(value) ? value : undefined;
    case "options":
      return Array.isArray(value) && value.every((option) => typeof option === "string")
        ? value
        : undefined;
    case "correct_answer":
      return (Array.isArray(value) ? value : [value]).every(
        (answer) => typeof answer === "string" || Number.isSafeInteger(answer),
      )
        ? value
        : undefined;
    default:
      return typeof value === "string" ? value : undefined;
  }
}

/** The question fields that are given, or null when one of them cannot be read. */
export function readQuestionFields(source: Fields): Fields | null {
  const fields: Fields = {};
  for (const [field, raw] of Object.entries(source)) {
    // The tool treats null as "not given".
    if (!QUESTION_FIELDS.has(field) || raw == null) continue;
    const value = readField(field, raw);
    if (value === undefined) return null;
    fields[field] = value;
  }
  return fields;
}

type ProposalContent = Pick<Proposal, "kind" | "questionId" | "args"> & { item?: number };

const isNewQuestion = (fields: Fields | null): fields is Fields =>
  fields !== null && isText(fields.question_type) && isText(fields.prompt);

function readBatch(items: unknown): ProposalContent[] | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const contents: ProposalContent[] = [];
  for (const [item, source] of items.entries()) {
    // The tool refuses the whole batch over an unknown field, even a null one.
    if (!isRecord(source) || Object.keys(source).some((key) => !QUESTION_FIELDS.has(key)))
      return null;
    const args = readQuestionFields(source);
    if (!isNewQuestion(args)) return null;
    contents.push({ kind: "create", questionId: null, args, item });
  }
  return contents;
}

function readAction(args: Fields): ProposalContent[] | null {
  const given = new Set(Object.keys(args).filter((key) => args[key] != null));
  // Anything the workspace would not show has to be confirmed on the card.
  const only = (...allowed: string[]) =>
    [...given].every(
      (key) => key === "action" || key === "contest_id" || allowed.includes(key),
    );
  const questionId = isText(args.question_id) ? args.question_id : null;

  switch (args.action) {
    case "update": {
      const fields = readQuestionFields(args);
      return only("question_id", "existing_grades_action", "expected_revision", ...QUESTION_FIELDS) &&
        questionId !== null &&
        fields !== null &&
        Object.keys(fields).length > 0
        ? [{ kind: "update", questionId, args: fields }]
        : null;
    }
    case "delete":
      return only("question_id") && questionId !== null
        ? [{ kind: "delete", questionId, args: {} }]
        : null;
    case "create": {
      const fields = readQuestionFields(args);
      return only(...QUESTION_FIELDS) && isNewQuestion(fields)
        ? [{ kind: "create", questionId: null, args: fields }]
        : null;
    }
    case "batch_create":
      return only("items", "mode") && (args.mode == null || args.mode === "append")
        ? readBatch(args.items)
        : null;
    default:
      return null;
  }
}

/** One action the workspace cannot show exactly sends the whole round to the card. */
export function readPendingRequest(request: CopilotApprovalRequest): PendingRequest {
  const card: PendingRequest = { kind: "card" };
  const proposals: Proposal[] = [];
  const questionIds = new Set<string>();
  let contestId: string | null = null;

  for (const [actionIndex, { name, arguments: args }] of request.actions.entries()) {
    if (name !== "qjudge_exam" || !isRecord(args) || !isText(args.contest_id)) return card;
    contestId ??= args.contest_id;
    if (args.contest_id !== contestId) return card;
    const contents = readAction(args);
    if (!contents) return card;
    for (const { item, ...content } of contents) {
      if (content.questionId !== null) {
        if (questionIds.has(content.questionId)) return card;
        questionIds.add(content.questionId);
      }
      proposals.push({
        key: item === undefined ? `${actionIndex}` : `${actionIndex}:${item}`,
        actionIndex,
        contestId,
        ...content,
      });
    }
  }
  return contestId === null ? card : { kind: "workspace", contestId, proposals };
}

// --- Proposal to form ---

/** Same conversion as the tool: "1" is an index for choice questions and text otherwise. */
export function toToolAnswer(questionType: unknown, answer: unknown): unknown {
  if (!isChoiceType(questionType as ExamQuestionType)) return answer;
  if (Array.isArray(answer)) return answer.map((item) => toToolAnswer(questionType, item));
  return typeof answer === "string" && /^\s*\d+\s*$/.test(answer) ? Number(answer) : answer;
}

/** The tool turns a literal \n into a line break when the text has no real one. */
const toToolText = (text: string): string =>
  text.includes("\n") ? text : text.replaceAll("\\n", "\n");

/** What is stored after sending this prompt or explanation: the server trims both. */
export const savedText = (text: string): string => toToolText(text).trim();

/** A real line break keeps the tool from converting; the server trims it off again. */
const keepLiteral = (text: string): string =>
  text.includes("\\n") && !text.includes("\n") ? `${text}\n` : text;

/** The fields the tool converts. It leaves options and answers alone. */
export const isToolText = (field: string): boolean =>
  field === "prompt" || field === "explanation";

/** What the server stores for fields a new question leaves out. */
const newQuestion = (proposal: Proposal): ExamQuestion => ({
  id: proposal.questionId ?? "",
  contestId: proposal.contestId,
  questionType: "essay",
  prompt: "",
  options: [],
  explanation: "",
  score: 1,
  order: 0,
  createdAt: "",
  updatedAt: "",
});

function proposedForm(proposal: Proposal, original: ExamQuestion | null): QuestionFormState {
  const base = original ?? newQuestion(proposal);
  const { args } = proposal;
  const questionType = (args.question_type ?? base.questionType) as ExamQuestionType;
  // Only proposed values pass through the tool. Converting a stored one would
  // make an untouched field look edited and write it.
  const text = (proposed: unknown, stored: string) =>
    typeof proposed === "string" ? toToolText(proposed) : stored;
  return toFormState({
    ...base,
    questionType,
    prompt: text(args.prompt, base.prompt),
    explanation: text(args.explanation, base.explanation),
    score: (args.score ?? base.score) as number,
    options: (args.options ?? base.options) as string[],
    correctAnswer:
      args.correct_answer == null
        ? base.correctAnswer
        : toToolAnswer(questionType, args.correct_answer),
  });
}

export function createDraft(proposal: Proposal, original: ExamQuestion | null): ProposalDraft {
  return {
    form: proposedForm(proposal, original),
    skipped: [],
    verdict: null,
    gradesAction: null,
  };
}

export function toggleSkipped(
  draft: ProposalDraft,
  block: ProposalBlock,
  proposal: Proposal,
  original: ExamQuestion,
): ProposalDraft {
  const skipping = !draft.skipped.includes(block);
  const source = skipping ? toFormState(original) : proposedForm(proposal, original);
  const restored = Object.fromEntries(BLOCK_FORM_KEYS[block].map((key) => [key, source[key]]));
  return {
    ...draft,
    form: { ...draft.form, ...restored },
    skipped: skipping
      ? [...draft.skipped, block]
      : draft.skipped.filter((item) => item !== block),
  };
}

// --- Form to tool fields ---

function toolValues(form: QuestionFormState): Fields {
  // The tool has no document answers. As plain text, buildPayload keeps every
  // value the form holds instead of blanking the explanation and the answer.
  const payload = buildPayload({ ...form, answerFormat: "plain_text" });
  return { ...payload, options: payload.options ?? [] };
}

/** Values already in place before the write; a new question starts without the rest. */
const valuesBefore = (original: ExamQuestion | null): Fields =>
  original ? toolValues(toFormState(original)) : { options: [], explanation: "" };

/** A new type alone can make the stored answer read differently, such as 0 as "0". */
const storedAnswerAs = (original: ExamQuestion, questionType: ExamQuestionType): unknown =>
  valuesBefore({ ...original, questionType }).correct_answer;

/**
 * The fields to write so that the saved question equals `draft.form`: what the
 * agent proposed and the teacher kept, and anything else that differs.
 */
export function submittedFields(
  proposal: Proposal,
  draft: ProposalDraft,
  original: ExamQuestion | null,
): Fields {
  const before = valuesBefore(original);
  if (original) before.correct_answer = storedAnswerAs(original, draft.form.questionType);
  const after = toolValues(draft.form);
  const fields: Fields = {};
  for (const block of BLOCKS) {
    const kept = !draft.skipped.includes(block);
    for (const field of BLOCK_FIELDS[block]) {
      const value = after[field];
      const proposed = kept && field in proposal.args;
      if (value != null && (proposed || !sameValue(before[field], value)))
        fields[field] = isToolText(field) ? keepLiteral(value as string) : value;
    }
  }
  return fields;
}

export function changedBlocks(
  original: ExamQuestion | null,
  form: QuestionFormState,
): ProposalBlock[] {
  const before = valuesBefore(original);
  const after = toolValues(form);
  return BLOCKS.filter(
    (block) =>
      // A new question always has an answer to look at, even an unset one.
      (original === null && block === "answer") ||
      BLOCK_FIELDS[block].some((field) => !sameValue(before[field], after[field])),
  );
}

// --- Checks before a proposal may be applied ---

export const isValidScore = (score: string): boolean =>
  /^\s*\d+\s*$/.test(score) && Number(score) > 0 && Number.isSafeInteger(Number(score));

/** Drops differences that are not saved, so they do not count as grading changes. */
export const asSaved = (form: QuestionFormState): QuestionFormState => ({
  ...form,
  score: String(Number(form.score)),
  prompt: form.prompt.trim(),
  options: form.options.map((option) => option.trim()),
  explanation: form.explanation.trim(),
  essayReferenceAnswer: form.essayReferenceAnswer.trim(),
  shortAnswer: form.shortAnswer.trim(),
});

export function requiredGradesActions(
  original: ExamQuestion,
  form: QuestionFormState,
  answered: boolean,
): ExistingGradesAction[] {
  if (!answered) return [];
  const impact = classifyLockedQuestionSave(asSaved(toFormState(original)), asSaved(form), null);
  if (impact.kind === "objective-regrade") return ["regrade"];
  if (impact.kind === "subjective-review") return ["keep", "mark_pending"];
  return [];
}

/** Saved answers refer to option positions, so existing ones may only be reworded. */
function breaksAnsweredExam(original: ExamQuestion, fields: Fields): boolean {
  if ("question_type" in fields && fields.question_type !== original.questionType) return true;
  const before = original.options;
  const after = (fields.options ?? before) as string[];
  if (sameValue(before, after)) return false;
  if (original.questionType === "true_false" || after.length < before.length) return true;
  const replaced = before.filter((option, index) => option !== after[index]);
  const inserted = new Set(after.filter((option, index) => option !== before[index]));
  return replaced.some((option) => inserted.has(option));
}

const isGiven = (answer: unknown): boolean =>
  Array.isArray(answer) ? answer.length > 0 : typeof answer === "string" ? isText(answer) : answer != null;

/** The tool can replace an answer but not clear it, and the server refuses unknown options. */
function needsAnswer(
  proposal: Proposal,
  draft: ProposalDraft,
  original: ExamQuestion | null,
  fields: Fields,
): boolean {
  const { form, skipped } = draft;
  const answer = toolValues(form).correct_answer;
  if (answer != null) {
    return (
      isChoiceType(form.questionType) &&
      [answer].flat().some((index) => !(Number(index) < form.options.length))
    );
  }
  if (!skipped.includes("answer") && isGiven(proposal.args.correct_answer)) return true;
  if (!original) return false;
  if (
    valuesBefore(original).correct_answer != null ||
    storedAnswerAs(original, form.questionType) != null
  )
    return true;
  // An unusable stored answer is checked again once its type or options are sent.
  return (
    isChoiceType(form.questionType) &&
    original.correctAnswer != null &&
    ("question_type" in fields || "options" in fields)
  );
}

export function proposalError(
  proposal: Proposal,
  draft: ProposalDraft,
  original: ExamQuestion | null,
  answered: boolean,
): ProposalError | null {
  if (proposal.kind !== "create" && !original) return "questionMissing";
  if (proposal.kind === "delete") return answered ? "answeredExam" : null;

  const { form } = draft;
  const fields = submittedFields(proposal, draft, original);
  const scoreTouched =
    "score" in fields || !original || form.score !== toFormState(original).score;
  if (scoreTouched && !isValidScore(form.score)) return "invalidScore";
  // The tool refuses a whole batch over one new question without a prompt.
  if (!original && !isText(form.prompt)) return "promptRequired";
  if (answered && original && breaksAnsweredExam(original, fields)) return "answeredExam";
  if (Object.keys(fields).length > 0) {
    const optionError = getQuestionValidationError(form, { requireScore: false });
    if (optionError) return optionError;
  }
  if (needsAnswer(proposal, draft, original, fields)) return "answerRequired";
  if (original) {
    const required = requiredGradesActions(original, form, answered);
    if (required.length > 0 && !required.some((action) => action === draft.gradesAction))
      return "gradesActionRequired";
  }
  return null;
}
