import { describe, expect, it } from "vitest";
import type { ParticipantDashboard } from "@/core/entities/contest.entity";
import { caseItems, itemsFor, studentNeighbours } from "./studentsModel";

it("finds the previous and next student in the list the drawer was opened from", () => {
  const order = ["1", "2", "3"];
  expect(studentNeighbours(order, "2")).toEqual({ previous: "1", next: "3" });
  expect(studentNeighbours(order, "1")).toEqual({ previous: null, next: "2" });
  expect(studentNeighbours(order, "9")).toEqual({ previous: null, next: null });
});

describe("caseItems", () => {
  const status = (code: string) => ({ code, label: code, color: "gray" });
  const paper = {
    contestType: "paper_exam",
    report: {
      overviewRows: [],
      questionDetails: [
        { questionId: "a", questionLabel: "1", index: 1, score: 2, maxScore: 2, status: status("correct") },
        { questionId: "b", index: 2, score: 1, maxScore: 4, status: status("partial") },
        { questionId: "c", index: 3, score: null, maxScore: 8, status: status("pending") },
        { questionId: "d", index: 4, score: null, maxScore: 2, status: status("missing") },
        { questionId: "e", index: 5, score: 0, maxScore: 2, status: status("excluded") },
      ],
    },
  } as unknown as ParticipantDashboard;

  it("gives each paper question its label and result tone", () => {
    expect(caseItems(paper).map((item) => [item.id, item.label, item.tone])).toEqual([
      ["a", "1", "full"], ["b", "2", "partial"], ["c", "3", "pending"], ["d", "4", "blank"], ["e", "5", "void"],
    ]);
  });

  it("keeps the questions that lost points or wait for a grade", () => {
    expect(itemsFor(caseItems(paper), "lost").map((item) => item.id)).toEqual(["b", "d"]);
    expect(itemsFor(caseItems(paper), "ungraded").map((item) => item.id)).toEqual(["c"]);
  });

  it("reads a coding problem's tone from its score and tries", () => {
    const coding = {
      contestType: "coding",
      report: { problemGrid: [], trend: { submissionTimeline: [], cumulativeProgress: [], statusCounts: {} }, problemDetails: [
        { problemId: "p", label: "A", title: "A + B", score: 100, maxScore: 100, tries: 1, bestSubmission: null },
        { problemId: "q", label: "B", title: "Sort", score: 0, maxScore: 100, tries: 3, bestSubmission: null },
        { problemId: "r", label: "C", title: "Graph", score: 0, maxScore: 100, tries: 0, bestSubmission: null },
      ] },
    } as unknown as ParticipantDashboard;
    expect(caseItems(coding).map((item) => [item.label, item.tone])).toEqual([["A", "full"], ["B", "zero"], ["C", "blank"]]);
  });
});
