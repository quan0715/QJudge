import { describe, expect, it } from "vitest";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import { toFormState } from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import {
  answerSummary,
  changedFields,
  changedFormBlocks,
  fieldsToSave,
  isUnsaved,
  rebaseEdit,
  removeOption,
  switchQuestionType,
  takeBlocks,
  toggleCorrectOption,
  withSaved,
} from "./questionForm";

const question = (overrides: Partial<ExamQuestion> = {}): ExamQuestion => ({
  id: "q1",
  contestId: "c1",
  questionType: "single_choice",
  prompt: "Prompt",
  options: ["a", "b", "c"],
  correctAnswer: 1,
  explanation: "",
  score: 5,
  order: 0,
  createdAt: "",
  updatedAt: "",
  ...overrides,
});
const form = (overrides: Partial<ExamQuestion> = {}) => toFormState(question(overrides));
const multiple = (correctAnswer: number[]) => form({ questionType: "multiple_choice", correctAnswer });

describe("changedFormBlocks", () => {
  it("names the blocks that differ", () => {
    const before = form();
    expect(changedFormBlocks(before, before)).toEqual([]);
    expect(changedFormBlocks(before, { ...before, score: "6", explanation: "why" })).toEqual(["score", "explanation"]);
    expect(changedFormBlocks(before, { ...before, options: ["a", "b"] })).toEqual(["answer"]);
    expect(changedFormBlocks(before, { ...before, singleAnswerIndex: "0" })).toEqual(["answer"]);
  });

  it("ignores what a switched type leaves behind", () => {
    const before = form();
    const back = switchQuestionType(switchQuestionType(before, "multiple_choice"), "single_choice");
    expect(changedFormBlocks(before, back)).toEqual([]);
  });
});

describe("switchQuestionType", () => {
  it("keeps the correct option", () => {
    expect(switchQuestionType(form(), "multiple_choice").multiAnswerIndexes).toEqual(["1"]);
    expect(switchQuestionType(multiple([2]), "single_choice").singleAnswerIndex).toBe("2");
  });

  it("does not bring back an answer that was cleared", () => {
    const unset = { ...form({ correctAnswer: null }), multiAnswerIndexes: ["2"] };
    expect(switchQuestionType(unset, "multiple_choice").multiAnswerIndexes).toEqual([]);
  });

  it("keeps the reference answer", () => {
    const essay = form({ questionType: "essay", options: [], correctAnswer: "key" });
    expect(switchQuestionType(essay, "short_answer").shortAnswer).toBe("key");
  });
});

describe("removeOption", () => {
  it("lets the correct answers follow their options", () => {
    expect(removeOption(form(), 0)).toMatchObject({ options: ["b", "c"], singleAnswerIndex: "0" });
    expect(removeOption(form(), 1)).toMatchObject({ options: ["a", "c"], singleAnswerIndex: "" });
    expect(removeOption(form(), 2)).toMatchObject({ options: ["a", "b"], singleAnswerIndex: "1" });
    expect(removeOption(multiple([0, 2]), 0).multiAnswerIndexes).toEqual(["1"]);
  });
});

describe("toggleCorrectOption", () => {
  it("replaces the only answer, or adds and removes one in option order", () => {
    expect(toggleCorrectOption(form(), 0).singleAnswerIndex).toBe("0");
    expect(toggleCorrectOption(multiple([2]), 0).multiAnswerIndexes).toEqual(["0", "2"]);
    expect(toggleCorrectOption(multiple([0, 2]), 0).multiAnswerIndexes).toEqual(["2"]);
  });
});

describe("answerSummary", () => {
  it("reads as the options' letters or as the text", () => {
    expect(answerSummary(form())).toBe("B");
    expect(answerSummary(multiple([0, 2]))).toBe("A, C");
    expect(answerSummary(form({ correctAnswer: null }))).toBe("");
    expect(answerSummary(form({ questionType: "short_answer", options: [], correctAnswer: 0 }))).toBe("0");
  });
});

describe("changedFields", () => {
  it("holds only what differs from the stored question", () => {
    const stored = question();
    expect(changedFields({ stored, form: { ...form(), prompt: " Prompt " } })).toEqual({});
    expect(changedFields({ stored, form: { ...form(), singleAnswerIndex: "" } })).toEqual({ correct_answer: null });
  });
});

describe("fieldsToSave", () => {
  const edit = { stored: question(), form: { ...form(), singleAnswerIndex: "0" } };

  it("keeps the type, options and answer together until students answer", () => {
    expect(fieldsToSave(edit, false)).toEqual({
      question_type: "single_choice",
      options: ["a", "b", "c"],
      correct_answer: 0,
    });
    expect(fieldsToSave(edit, true)).toEqual({ correct_answer: 0 });
    expect(fieldsToSave({ stored: question(), form: { ...form(), score: "6" } }, false)).toEqual({ score: 6 });
  });

  it("does not touch the plain answer of a document question", () => {
    const stored = question({ questionType: "essay", options: [], correctAnswer: "Key", answerFormat: "open_document" });
    const switched = switchQuestionType(toFormState(stored), "short_answer");
    expect(fieldsToSave({ stored, form: switched }, false)).toEqual({ question_type: "short_answer" });
  });
});

describe("rebaseEdit", () => {
  const edit = { stored: question(), form: { ...form(), prompt: "Mine " } };

  it("keeps the edits as typed and takes the rest from the stored question", () => {
    const stored = question({ score: 6 });
    expect(rebaseEdit(edit, stored)).toEqual({
      edit: { stored, form: { ...form({ score: 6 }), prompt: "Mine " } },
      conflict: false,
    });
  });

  it("tells when somebody else changed the same thing", () => {
    expect(rebaseEdit(edit, question({ prompt: "Theirs" }))).toMatchObject({
      edit: { form: { prompt: "Mine " } },
      conflict: true,
    });
    expect(rebaseEdit(edit, question({ prompt: "Mine" })).conflict).toBe(false);
  });

  it("keeps a field that was edited back while it was being saved", () => {
    const undone = withSaved({ stored: question(), form: form() }, { prompt: "Mine" });
    const { edit: after, conflict } = rebaseEdit(undone, question({ prompt: "Mine" }));
    expect(after.form.prompt).toBe("Prompt");
    expect(isUnsaved(after)).toBe(true);
    expect(conflict).toBe(false);
  });

  it("follows a change that came back with a save of the same block", () => {
    const options = ["new", "b", "c"];
    const saved = withSaved({ stored: question(), form: { ...form(), options } }, { options });
    const { edit: after, conflict } = rebaseEdit(saved, question({ options, correctAnswer: 2 }));
    expect(after.form).toMatchObject({ options, singleAnswerIndex: "2" });
    expect(isUnsaved(after)).toBe(false);
    expect(conflict).toBe(false);
  });
});

describe("takeBlocks", () => {
  it("takes the type, options and answer together", () => {
    const edited = { ...form(), singleAnswerIndex: "0", score: "9" };
    const taken = takeBlocks(edited, ["answer"]);
    expect(taken).toMatchObject({ questionType: "single_choice", options: ["a", "b", "c"], singleAnswerIndex: "0" });
    expect(taken).not.toHaveProperty("score");
  });
});
