import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { cellKey, type ResultsCell, type ResultsData, type ResultsQuestion } from "./resultsModel";
import { ResultsRoster } from "./ResultsRoster";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, fallback?: unknown) => (typeof fallback === "string" ? fallback : key) }),
}));

const question = (id: string, label: string, maxScore: number, kind: ResultsQuestion["kind"] = "essay"): ResultsQuestion => ({
  id, label, maxScore, kind, prompt: "", counted: true, answered: 0, average: null, rate: null, distribution: [],
});

function data(questions: ResultsQuestion[], students: ResultsData["students"], cells: Record<string, ResultsCell>): ResultsData {
  return { questions, students, cells: new Map(Object.entries(cells)) };
}

const paperRoster = data(
  [question("q1", "01", 4), question("q2", "02", 6), question("q3", "03", 10)],
  [{ id: "2", name: "學生 2", rank: null, total: 3 }, { id: "9", name: "學生 9", rank: null, total: null }],
  {
    [cellKey("q1", "2")]: { score: 3, max: 4, answered: true },
    [cellKey("q2", "2")]: { score: null, max: 6, answered: true },
    [cellKey("q3", "2")]: { score: null, max: 10, answered: false },
  },
);

const codingRoster = data(
  [question("p1", "A", 50, "coding"), question("p2", "B", 50, "coding")],
  [{ id: "u1", name: "學生 1", rank: 1, total: 100, solved: 2, penalty: 30, submissions: 3 }],
  {},
);

const appeal = (id: number, status: GradeAppeal["status"], waiting: GradeAppeal["waiting_for"]): GradeAppeal => ({
  id, exam_answer: id, question_id: "q1", question_order: 1, question_prompt: "", student_id: 2, student_username: "s2",
  status, waiting_for: waiting, created_at: "2026-12-01T00:00:00Z", closed_at: null, closed_by: null,
  last_message_at: "2026-12-0" + id + "T00:00:00Z",
});
const waiting = appeal(1, "open", "staff");

const rows = () => screen.getAllByRole("row").slice(1);

it("lists one row per paper student with answered and ungraded counts", () => {
  render(<ResultsRoster data={paperRoster} ranked={false} appeals={[waiting]} onOpenStudent={vi.fn()} />);
  const row = rows()[0];
  expect(within(row).getByText("2/3")).toBeVisible();
  expect(within(row).getByText("1")).toBeVisible();
  expect(within(row).getByText("等待教師回覆")).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "examWorkspace.results.answeredColumn" })).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "01" })).toBeNull();
});

it("writes a dash when nothing waits for grading", () => {
  const graded = data(paperRoster.questions, paperRoster.students, {
    ...Object.fromEntries(paperRoster.cells), [cellKey("q2", "2")]: { score: 0, max: 6, answered: true },
  });
  render(<ResultsRoster data={graded} ranked={false} onOpenStudent={vi.fn()} />);
  expect(within(rows()[0]).getByText("—")).toBeVisible();
});

it("shows rank, solved and submissions for coding", () => {
  render(<ResultsRoster data={codingRoster} ranked onOpenStudent={vi.fn()} />);
  const row = rows()[0];
  expect(within(row).getByText("2/2")).toBeVisible();
  expect(within(row).getByText("3")).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "examWorkspace.results.submissionsColumn" })).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "examWorkspace.results.appealColumn" })).toBeNull();
});

it("prefers the appeal waiting for staff when a student has several", () => {
  render(<ResultsRoster data={paperRoster} ranked={false} appeals={[appeal(3, "closed", null), waiting]} onOpenStudent={vi.fn()} />);
  const row = rows()[0];
  expect(within(row).getByText("等待教師回覆")).toBeVisible();
  expect(within(row).queryByText("已結案")).toBeNull();
});

it("opens a student from the row", () => {
  const onOpenStudent = vi.fn();
  render(<ResultsRoster data={paperRoster} ranked={false} onOpenStudent={onOpenStudent} />);
  fireEvent.click(screen.getByRole("button", { name: "學生 2" }));
  expect(onOpenStudent).toHaveBeenCalledWith("2");
});

it("leaves the total blank for a student who never submitted", () => {
  const { container } = render(<ResultsRoster data={paperRoster} ranked={false} onOpenStudent={vi.fn()} />);
  const last = rows().at(-1)!;
  expect(within(last).getByRole("button", { name: "學生 9" })).toBeVisible();
  expect(last.querySelector("[data-total]")?.textContent).toBe("");
  expect(container.querySelector("[data-total] [style]")).not.toBeNull();
});

it("leaves questions that do not count out of the answered and ungraded counts", () => {
  const excluded = data(paperRoster.questions.map((item) => (item.id === "q2" ? { ...item, counted: false } : item)),
    paperRoster.students, Object.fromEntries(paperRoster.cells));
  render(<ResultsRoster data={excluded} ranked={false} onOpenStudent={vi.fn()} />);
  const row = rows()[0];
  expect(within(row).getByText("1/2")).toBeVisible();
  expect(within(row).getByText("—")).toBeVisible();
});

it("measures the total bar against the full mark it is given", () => {
  const { container } = render(<ResultsRoster data={paperRoster} ranked={false} maxTotal={6} onOpenStudent={vi.fn()} />);
  expect(container.querySelector<HTMLElement>("[data-total] [style]")?.style.width).toBe("50%");
});
