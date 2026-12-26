import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ContestSolveScreen from "../screens/ContestSolveScreen";
import { getContestTypeModule } from "./registry";

const context = vi.hoisted(() => ({ contest: { contestType: "coding" } }));
vi.mock("../contexts/ContestContext", () => ({ useContest: () => context }));
vi.mock("../screens/ContestProblemScreen", () => ({ default: () => <p>coding screen</p> }));
vi.mock("../screens/paperExam/PaperExamAnsweringScreen", () => ({ default: () => <p>paper screen</p> }));

const coding = getContestTypeModule("coding");
const paper = getContestTypeModule("paper_exam");
const classroom = { boundClassroomId: "5" };
const path = "/classrooms/5/contest/7";

it.each([
  ["coding", "coding screen"],
  ["paper_exam", "paper screen"],
])("renders the %s answering screen through the solve route", async (type, expected) => {
  context.contest.contestType = type;
  render(
    <MemoryRouter initialEntries={["/7/solve"]}>
      <Routes>
        <Route path="/:contestId/solve" element={<ContestSolveScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(await screen.findByText(expected)).toBeTruthy();
});

it("keeps the type-specific export targets in dialog order", () => {
  expect(coding.exportTargets).toEqual(["coding-pdf", "coding-markdown", "results-csv"]);
  expect(paper.exportTargets).toEqual(["exam-question", "exam-answer", "results-csv"]);
});

it("preserves fallback and pre-start entry paths", () => {
  expect(getContestTypeModule(null)).toBe(coding);
  for (const module of [coding, paper]) expect(module.getAnsweringEntryPath("7")).toBe("/classrooms");
  expect(paper.getAnsweringEntryPath("7", classroom)).toBe(path + "/solve");
  expect(coding.getAnsweringEntryPath("7", classroom)).toBe(path);
  expect(coding.getAnsweringEntryPath("7", { ...classroom, individualDurationMinutes: 30 })).toBe(path + "/solve");
});

it("uses the first problem in display order without rearranging the source", () => {
  const problems = [
    { id: "b", problemId: "2", order: 2, title: "Second", label: "B" },
    { id: "a", problemId: "1", order: 1, title: "First", label: "A" },
  ];
  expect(coding.getAnsweringEntryPath("7", { ...classroom, problems })).toBe(path + "/solve/1");
  expect(problems[0].id).toBe("b");
  problems[1].problemId = "";
  expect(coding.getAnsweringEntryPath("7", { ...classroom, problems })).toBe(path + "/solve/a");
});
