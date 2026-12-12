import { describe, expect, it } from "vitest";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import type { GradingAnswerRow, QuestionProgress } from "../../../settings/grading/gradingTypes";
import { buildPaperResults } from "./paperResults";
import { cellKey } from "./resultsModel";

const labels = { unanswered: "unanswered", other: "other", full: "full", partial: "partial", zero: "zero", ungraded: "ungraded" };

function question(id: string, index: number, questionType: ExamQuestionType, extra: Partial<QuestionProgress> = {}): QuestionProgress {
  return {
    questionId: id, questionIndex: index, questionLabel: String(index), questionType, prompt: "Prompt " + id,
    maxScore: 2, totalAnswers: 0, gradedCount: 0, progressPercent: 0, isObjective: questionType !== "essay" && questionType !== "short_answer",
    ...extra,
  };
}

function row(q: QuestionProgress, studentId: string, answerContent: Record<string, unknown>, score: number | null): GradingAnswerRow {
  return {
    id: q.questionId + "-" + studentId, studentId, studentUsername: "s" + studentId, studentDisplayName: "學生 " + studentId,
    questionId: q.questionId, questionIndex: q.questionIndex, questionPrompt: q.prompt, questionType: q.questionType,
    questionOptions: ["甲", "乙"], maxScore: q.maxScore, answerContent, score, feedback: "", gradedBy: null, gradedAt: null,
    isAutoGraded: false, correctAnswer: q.questionType === "single_choice" ? 1 : null, scorePolicy: q.scorePolicy,
  };
}

const choice = question("q1", 1, "single_choice");
const short = question("q2", 2, "short_answer");
const essay = question("q3", 3, "essay", { maxScore: 5 });
const excluded = question("q4", 4, "essay", { scorePolicy: "excluded" });
const questionProgress = [essay, choice, excluded, short];
const students = [
  { studentId: "1", username: "s1", displayName: "學生 1" },
  { studentId: "2", username: "s2", displayName: "學生 2" },
  { studentId: "3", username: "s3", displayName: "學生 3" },
];
const answersByQuestion = new Map<string, GradingAnswerRow[]>([
  ["q1", [row(choice, "1", { selected: 0 }, 0), row(choice, "2", { selected: 1 }, 2)]],
  ["q2", [row(short, "1", { text: "18 " }, 2), row(short, "2", { text: "18" }, 2)]],
  ["q3", [row(essay, "1", { text: "essay" }, 2), row(essay, "2", { text: "essay" }, 5)]],
  ["q4", [row(excluded, "2", { text: "skip" }, 1)]],
]);
const data = buildPaperResults({ questionProgress, students, answersByQuestion }, labels);

describe("buildPaperResults", () => {
  it("keeps paper order and pads plain numbers", () => {
    expect(data.questions.map((item) => item.label)).toEqual(["01", "02", "03", "04"]);
  });

  it("keeps subpart labels as they are", () => {
    const sub = buildPaperResults({ questionProgress: [question("q9", 14, "essay", { questionLabel: "14(a)" })], students, answersByQuestion: new Map() }, labels);
    expect(sub.questions[0].label).toBe("14(a)");
  });

  it("counts choices with the correct option and the unanswered row", () => {
    const q = data.questions.find((item) => item.kind === "single_choice")!;
    expect(q.distribution).toEqual([
      { label: "A", count: 1, correct: false },
      { label: "B", count: 1, correct: true },
      { label: "unanswered", count: 1 },
    ]);
    expect(q).toMatchObject({ answered: 2, average: 1, rate: 0.5 });
  });

  it("counts who left a question blank and who scored zero on it", () => {
    expect(data.questions.map((item) => [item.label, item.unanswered, item.zero])).toEqual([
      ["01", 1, 1], ["02", 1, 0], ["03", 1, 0], ["04", 2, 0],
    ]);
  });

  it("groups short answers by the score each copy earned", () => {
    const rows = [row(short, "1", { text: "18" }, 2), row(short, "2", { text: "18" }, 2), row(short, "3", { text: "17" }, 0)];
    const result = buildPaperResults({ questionProgress: [short], students, answersByQuestion: new Map([["q2", rows]]) }, labels);
    expect(result.questions[0].answerGroups).toEqual({ full: [{ text: "18", count: 2 }], partial: [], zero: [{ text: "17", count: 1 }], ungraded: 0, unanswered: 0 });
    expect(result.questions[0].distribution).toEqual([]);
  });

  it("keeps answers that differ only in spaces apart and skips blank ones", () => {
    const rows = [row(short, "1", { text: "18" }, 2), row(short, "2", { text: "18 " }, 2), row(short, "3", { text: "  " }, 0)];
    const result = buildPaperResults({ questionProgress: [short], students, answersByQuestion: new Map([["q2", rows]]) }, labels);
    expect(result.questions[0].answerGroups?.full).toEqual([{ text: "18", count: 1 }, { text: "18 ", count: 1 }]);
    expect(result.questions[0].answerGroups?.zero).toEqual([]);
  });

  it("puts partial scores in the middle group and counts ungraded apart", () => {
    const rows = [row(short, "1", { text: "18.0" }, 1), row(short, "2", { text: "18" }, null)];
    const result = buildPaperResults({ questionProgress: [short], students, answersByQuestion: new Map([["q2", rows]]) }, labels);
    expect(result.questions[0].answerGroups).toMatchObject({ partial: [{ text: "18.0", count: 1 }], ungraded: 1, unanswered: 1 });
  });

  it("folds answers past the eighth into one row per group", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ studentId: String(i), username: "s" + i, displayName: "學生 " + i }));
    const rows = many.map((s, i) => row(short, s.studentId, { text: "w" + (i === 11 ? 0 : i) }, 0));
    const result = buildPaperResults({ questionProgress: [short], students: many, answersByQuestion: new Map([["q2", rows]]) }, labels);
    const zero = result.questions[0].answerGroups!.zero;
    expect(zero).toHaveLength(9);
    expect(zero[0]).toEqual({ text: "w0", count: 2 });
    expect(zero[8]).toEqual({ text: "", count: 3, otherKinds: 3 });
  });

  it("shows score bands for essays and hides the ungraded band when empty", () => {
    const q = data.questions.find((item) => item.id === "q3")!;
    expect(q.distribution).toEqual([
      { label: "full", count: 1 }, { label: "partial", count: 1 }, { label: "zero", count: 0 }, { label: "unanswered", count: 1 },
    ]);
  });

  it("adds the ungraded band when an answer waits for grading", () => {
    const rows = [row(essay, "1", { text: "later" }, null)];
    const result = buildPaperResults({ questionProgress: [essay], students, answersByQuestion: new Map([["q3", rows]]) }, labels);
    expect(result.questions[0].distribution.map((item) => item.label)).toContain("ungraded");
    expect(result.questions[0].average).toBeNull();
  });

  it("leaves excluded questions without an average", () => {
    expect(data.questions.find((item) => item.id === "q4")).toMatchObject({ counted: false, average: null, rate: null });
  });

  it("shows a full-marks question as full for everyone it credits", () => {
    const gift = question("q5", 5, "essay", { scorePolicy: "full_marks" });
    const result = buildPaperResults({ questionProgress: [gift], students, answersByQuestion: new Map([["q5", [row(gift, "1", { text: "x" }, 0)]]]) }, labels);
    expect(result.cells.get(cellKey("q5", "1"))).toEqual({ score: 2, max: 2, answered: true });
    expect(result.questions[0]).toMatchObject({ average: 2, rate: 1 });
  });

  it("counts every student as a respondent so multiple picks do not shrink the shares", () => {
    expect(data.questions.every((item) => item.respondents === students.length)).toBe(true);
  });

  it("sorts students by total and puts students without answers last", () => {
    expect(data.students.map((student) => [student.id, student.total])).toEqual([["2", 9], ["1", 4], ["3", null]]);
    expect(data.students.every((student) => student.rank === null)).toBe(true);
  });

  it("records each cell", () => {
    expect(data.cells.get(cellKey("q3", "2"))).toEqual({ score: 5, max: 5, answered: true });
    expect(data.cells.get(cellKey("q1", "3"))).toEqual({ score: null, max: 2, answered: false });
  });

  it("handles an exam nobody has answered", () => {
    const empty = buildPaperResults({ questionProgress, students: [], answersByQuestion: new Map() }, labels);
    expect(empty.students).toEqual([]);
    expect(empty.questions[0]).toMatchObject({ answered: 0, average: null });
  });
});
