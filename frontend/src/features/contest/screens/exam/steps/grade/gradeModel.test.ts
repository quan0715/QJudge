import { describe, expect, it } from "vitest";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import type { QuestionProgress } from "@/features/contest/screens/settings/grading/gradingTypes";
import { cellKey, type ResultsData } from "../results/resultsModel";
import {
  buildCodingGradeOverview,
  buildPaperGradeOverview,
  isGradeWorkbenchMode,
} from "./gradeModel";

describe("isGradeWorkbenchMode", () => {
  it("detects workbench mode from mode=work and deep links only for paper exams", () => {
    expect(isGradeWorkbenchMode(new URLSearchParams(""), "paper_exam")).toBe(false);
    expect(isGradeWorkbenchMode(new URLSearchParams("mode=work"), "paper_exam")).toBe(true);
    expect(isGradeWorkbenchMode(new URLSearchParams("grading_question=q2"), "paper_exam")).toBe(true);
    expect(isGradeWorkbenchMode(new URLSearchParams("grading_student=u1"), "paper_exam")).toBe(true);
    expect(isGradeWorkbenchMode(new URLSearchParams("ai_grading_question=q1"), "paper_exam")).toBe(true);
    // The AI chat keeps its own session in ai_session_id, so it alone must not open the workbench.
    expect(isGradeWorkbenchMode(new URLSearchParams("ai_session_id=s1"), "paper_exam")).toBe(false);
    expect(isGradeWorkbenchMode(new URLSearchParams("mode=work&grading_student=u1"), "coding")).toBe(false);
  });
});

describe("buildPaperGradeOverview", () => {
  it("computes manual grading progress, next pending target, and awaiting appeals", () => {
    const questions: QuestionProgress[] = [
      {
        questionId: "q1",
        questionIndex: 1,
        questionLabel: "1",
        questionType: "single_choice",
        prompt: "What is **1+1**?",
        maxScore: 20,
        totalAnswers: 10,
        gradedCount: 10,
        progressPercent: 100,
        isObjective: true,
      },
      {
        questionId: "q2",
        questionIndex: 2,
        questionLabel: "2",
        questionType: "short_answer",
        prompt: "Explain recursion.",
        maxScore: 30,
        totalAnswers: 10,
        gradedCount: 10,
        progressPercent: 100,
        isObjective: false,
      },
      {
        questionId: "q3",
        questionIndex: 3,
        questionLabel: "3",
        questionType: "essay",
        prompt: "Design a cache.",
        maxScore: 50,
        totalAnswers: 10,
        gradedCount: 4,
        progressPercent: 40,
        isObjective: false,
      },
    ];
    const appeals = [
      {
        id: 1,
        question_id: "q2",
        status: "open",
        waiting_for: "student",
      },
      {
        id: 2,
        question_id: "q3",
        status: "closed",
        waiting_for: null,
      },
    ] as GradeAppeal[];

    const overview = buildPaperGradeOverview(questions, appeals);
    expect(overview.autoQuestionCount).toBe(1);
    expect(overview.manualQuestionCount).toBe(2);
    expect(overview.totalManualAnswers).toBe(20);
    expect(overview.gradedManualAnswers).toBe(14);
    expect(overview.pendingManualAnswers).toBe(6);
    expect(overview.completionPercent).toBe(70);
    expect(overview.awaitingAppeals).toBe(1);
    expect(overview.nextPendingQuestionId).toBe("q3");
    expect(overview.rows[0].promptPreview).toBe("What is 1+1 ?");
    expect(overview.rows[0].bucket).toBe("autoGraded");
    expect(overview.rows[1].awaitingAppeals).toBe(1);
    expect(overview.rows[1].bucket).toBe("disputed");
    expect(overview.rows[2].pendingCount).toBe(6);
    expect(overview.rows[2].bucket).toBe("manualPending");
    expect(overview.questionBreakdown).toEqual({
      total: 3,
      autoGraded: 1,
      manualDone: 0,
      manualPending: 1,
      disputed: 1,
    });
  });

  it("handles auto-only exams with null completionPercent and falls back to awaiting appeal question", () => {
    const questions: QuestionProgress[] = [
      {
        questionId: "q1",
        questionIndex: 1,
        questionType: "true_false",
        prompt: "True or false",
        maxScore: 10,
        totalAnswers: 5,
        gradedCount: 5,
        progressPercent: 100,
        isObjective: true,
      },
    ];
    const overview = buildPaperGradeOverview(questions, [
      { id: 9, question_id: "q1", status: "open", waiting_for: "staff" } as GradeAppeal,
    ]);
    expect(overview.manualQuestionCount).toBe(0);
    expect(overview.completionPercent).toBeNull();
    expect(overview.nextPendingQuestionId).toBe("q1");
    expect(overview.questionBreakdown).toEqual({
      total: 1,
      autoGraded: 0,
      manualDone: 0,
      manualPending: 0,
      disputed: 1,
    });
  });

  it("caps completionPercent at 99% whenever pending manual answers remain", () => {
    const questions: QuestionProgress[] = [
      {
        questionId: "q1",
        questionIndex: 1,
        questionType: "essay",
        prompt: "Long essay",
        maxScore: 10,
        totalAnswers: 749,
        gradedCount: 747,
        progressPercent: 99,
        isObjective: false,
      },
    ];
    const partial = buildPaperGradeOverview(questions, []);
    expect(partial.gradedManualAnswers).toBe(747);
    expect(partial.pendingManualAnswers).toBe(2);
    expect(partial.completionPercent).toBe(99);

    const complete = buildPaperGradeOverview(
      [{ ...questions[0], gradedCount: 749, progressPercent: 100 }],
      []
    );
    expect(complete.pendingManualAnswers).toBe(0);
    expect(complete.completionPercent).toBe(100);
  });
});

describe("buildCodingGradeOverview", () => {
  it("computes submission total, submitted students, and problem AC ratios", () => {
    const data: ResultsData = {
      questions: [
        {
          id: "p1",
          label: "A",
          kind: "coding",
          prompt: "Two Sum",
          maxScore: 100,
          counted: true,
          answered: 2,
          average: 50,
          rate: 0.5,
          unanswered: 1,
          zero: 1,
          distribution: [],
        },
      ],
      students: [
        { id: "u1", name: "Alice", rank: 1, total: 100, solved: 1, submissions: 2 },
        { id: "u2", name: "Bob", rank: 2, total: 0, solved: 0, submissions: 3 },
        { id: "u3", name: "Cara", rank: 3, total: null, solved: 0, submissions: 0 },
      ],
      cells: new Map([
        [cellKey("p1", "u1"), { score: 100, max: 100, status: "AC", tries: 2, answered: true }],
        [cellKey("p1", "u2"), { score: 0, max: 100, status: "WA", tries: 3, answered: true }],
        [cellKey("p1", "u3"), { score: null, max: 100, tries: 0, answered: false }],
      ]),
    };

    expect(buildCodingGradeOverview(data)).toEqual({
      totalSubmissions: 5,
      submittedStudents: 2,
      totalStudents: 3,
      problems: [
        {
          id: "p1",
          label: "A",
          title: "Two Sum",
          maxScore: 100,
          acCount: 1,
          attemptedCount: 2,
          acRate: 50,
        },
      ],
    });
  });
});
