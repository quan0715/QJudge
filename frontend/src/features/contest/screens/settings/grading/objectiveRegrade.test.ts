import { describe, expect, it } from "vitest";
import { correctOptionIndexes, selectedOptionIndexes } from "./objectiveRegrade";
import type { GradingAnswerRow } from "./gradingTypes";

const buildRow = (partial: Partial<GradingAnswerRow>): GradingAnswerRow => ({
  id: partial.id ?? "a1",
  studentId: partial.studentId ?? "u1",
  studentUsername: partial.studentUsername ?? "student",
  studentDisplayName: partial.studentDisplayName ?? "student",
  questionId: partial.questionId ?? "q1",
  questionIndex: partial.questionIndex ?? 1,
  questionPrompt: partial.questionPrompt ?? "prompt",
  questionType: partial.questionType ?? "single_choice",
  questionOptions: partial.questionOptions ?? ["A", "B", "C"],
  maxScore: partial.maxScore ?? 5,
  answerContent: partial.answerContent ?? { selected: 1 },
  score: partial.score ?? null,
  feedback: partial.feedback ?? "",
  gradedBy: partial.gradedBy ?? null,
  gradedAt: partial.gradedAt ?? null,
  isAutoGraded: partial.isAutoGraded ?? false,
  correctAnswer: partial.correctAnswer ?? 1,
});

describe("grading workbench option indexes", () => {
  it("reads matching single choice indexes", () => {
    const row = buildRow({
      questionType: "single_choice",
      answerContent: { selected: 1 },
      correctAnswer: 1,
      maxScore: 8,
    });
    expect(selectedOptionIndexes(row)).toEqual([1]);
    expect(correctOptionIndexes(row)).toEqual([1]);
  });

  it("supports true_false bool/string/index normalization", () => {
    const row = buildRow({
      questionType: "true_false",
      answerContent: { selected: 0 },
      correctAnswer: "true",
      maxScore: 3,
    });
    expect(selectedOptionIndexes(row)).toEqual([0]);
    expect(correctOptionIndexes(row)).toEqual([0]);
  });

  it("normalizes the ordering of multiple choice indexes", () => {
    const row = buildRow({
      questionType: "multiple_choice",
      questionOptions: ["X", "Y", "Z"],
      answerContent: { selected: [2, 0] },
      correctAnswer: [0, 2],
      maxScore: 10,
    });
    expect(selectedOptionIndexes(row)).toEqual([0, 2]);
    expect(correctOptionIndexes(row)).toEqual([0, 2]);
  });
});
