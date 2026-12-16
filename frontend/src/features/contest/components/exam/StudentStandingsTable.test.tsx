import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { ScoreboardData } from "@/core/entities/contest.entity";
import StudentStandingsTable from "./StudentStandingsTable";
it("shows verdicts instead of partial points or negative attempts without recalculating rank", () => {
  const cell = { status: "WA" as const, tries: 4, time: null, pending: false, score: 30, max_score: 100 };
  const data: ScoreboardData = { contestId:"x", contestName:"Exam", problems:[{id:"a",problemId:"a",label:"A",order:0,score:100},{id:"b",problemId:"b",label:"B",order:1,score:100}], rows:[{userId:"me",displayName:"王同學",rank:4,solvedCount:0,totalScore:30,penalty:0,problems:{a:cell,b:{...cell,status:null,pending:true,score:0}}}] };
  render(<StudentStandingsTable data={data} currentUserId="me" />);
  const row = screen.getByRole("row", {name:/王同學/});
  expect(row).toHaveAttribute("aria-current", "true");
  expect(within(row).getByText("WA")).toHaveAttribute("title", "WA · 得分 30 / 100 · 提交 4 次");
  expect(row).not.toHaveTextContent("30 / 100");
  expect(row).not.toHaveTextContent("−4");
  expect(within(row).getByLabelText(/評測中/)).toBeVisible();
  expect(within(row).getByText("4")).toBeVisible();
  expect(within(row).getByText("30")).toBeVisible();
  expect(screen.queryByRole("definition")).toBeNull();
  expect(within(row).queryByRole("button")).toBeNull();
  expect(within(row).queryByRole("link")).toBeNull();
});

it("shows the supplied problem labels past Z", () => {
  const problems = ["Z", "AA", "AB"].map((label, index) => ({
    id: label, problemId: label, label, order: 25 + index, score: 100,
  }));
  render(<StudentStandingsTable data={{ contestId: "exam", contestName: "Exam", problems, rows: [] }} />);
  for (const { label } of problems) {
    expect(screen.getByRole("columnheader", { name: label })).toBeVisible();
  }
});

it("identifies only the signed-in student, even with duplicate names or no ranked entry", () => {
  const rows = ["other", "me"].map((userId, index) => ({
    userId, displayName: "同學", rank: index + 1, solvedCount: 0, totalScore: 0, penalty: 0, problems: {},
  }));
  const data = { contestId: "exam", contestName: "Exam", problems: [], rows };
  const view = render(<StudentStandingsTable data={data} currentUserId="me" />);
  expect(screen.getAllByRole("row", { current: true })).toHaveLength(1);
  expect(screen.getByRole("row", { current: true })).toHaveTextContent("2同學");
  expect(screen.getByText("2")).toBeVisible();
  view.rerender(<StudentStandingsTable data={data} currentUserId="unranked" />);
  expect(screen.queryByRole("row", { current: true })).toBeNull();
  expect(screen.queryByText("同學")).toBeNull();
});

it("hides peer names even in older payloads and shows pending before a previous failure", () => {
  const cell = { status: "WA" as const, tries: 3, time: null, pending: false, score: 0 };
  const peer = {
    userId: "anon:123", anonymousName: "周杰倫", displayName: "private-account",
    rank: 1, solvedCount: 1, totalScore: 100, penalty: 0,
    problems: {
      A: { ...cell, status: "AC" as const, score: 100 },
      B: { ...cell, pending: true },
      C: { ...cell, status: "TLE" as const },
      D: cell,
    },
  };
  const problems = ["A", "B", "C", "D", "E"].map((id, order) => ({
    id, problemId: id, label: id, order, score: 100,
  }));
  const data = { contestId: "exam", contestName: "Exam", problems, rows: [peer] };
  const view = render(<StudentStandingsTable data={data} currentUserId="me" />);
  expect(screen.getByText("周杰倫")).toBeVisible();
  expect(view.container.innerHTML).not.toContain("private-account");
  for (const text of ["AC", "評測中", "TLE", "WA", "—"]) expect(screen.getByText(text)).toBeVisible();
  expect(view.container).not.toHaveTextContent("−3");
  view.rerender(<StudentStandingsTable data={{ ...data, rows: [{ ...peer, anonymousName: undefined }] }} />);
  expect(view.container.innerHTML).not.toContain("private-account");
});

it("reveals the current student on entry without pulling them back during live rank changes", () => {
  const me = { userId: "me", displayName: "同學", rank: 55, solvedCount: 1, totalScore: 10, penalty: 0, problems: {} };
  const data = { contestId: "exam", contestName: "Exam", problems: [], rows: [me] };
  const view = render(<StudentStandingsTable data={data} />);
  const viewport = screen.getByRole("region");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 420, 500);
  screen.getByRole("table").querySelector("thead")!.getBoundingClientRect = () => new DOMRect(0, 0, 420, 40);
  screen.getByText("55").closest("tr")!.getBoundingClientRect = () => new DOMRect(0, 2000, 420, 56);
  view.rerender(<StudentStandingsTable data={data} currentUserId="me" />);
  expect(viewport.scrollTop).toBe(1758);
  viewport.scrollTop = 80;
  view.rerender(<StudentStandingsTable data={{ ...data, rows: [{ ...me, rank: 54 }] }} currentUserId="me" />);
  expect(viewport.scrollTop).toBe(80);
  expect(screen.getByRole("row", { current: true })).toHaveTextContent("54同學");
});
