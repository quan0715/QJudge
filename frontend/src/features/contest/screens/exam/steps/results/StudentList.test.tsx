import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StudentList } from "./StudentList";
import { cellKey, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const question = (id: string, label: string, kind = "essay"): ResultsQuestion => ({
  id, label, kind, prompt: "", maxScore: 125, counted: true, answered: 1, average: 60, rate: 0.5, unanswered: 0, zero: 0, distribution: [],
});
const student = (id: string, total: number | null, extra: Partial<ResultsStudent> = {}): ResultsStudent => ({ id, name: "Student " + id, rank: null, total, ...extra });
const paper: ResultsData = {
  questions: [question("q1", "01"), question("q2", "02")],
  students: [student("a", 200), student("b", null), student("c", 100), student("d", 150)],
  cells: new Map([
    [cellKey("q1", "c"), { score: 100, max: 125, answered: true }],
    [cellKey("q1", "a"), { score: null, max: 125, answered: true }],
  ]),
};

function props(overrides: Record<string, unknown> = {}) {
  return { data: paper, maxTotal: 250, coding: false, appealing: new Set<string>(), selected: null, highlight: null,
    usernames: new Map<string, string>(), onHover: vi.fn(), onOpen: vi.fn(), onOpenCell: vi.fn(), ...overrides };
}
const names = () => screen.getAllByRole("button", { name: /^Student / }).map((button) => button.getAttribute("aria-label"));

it("orders students low to high and opens one with that order", () => {
  const p = props();
  render(<StudentList {...p} />);
  expect(names()).toEqual(["Student c", "Student d", "Student a", "Student b"]);
  fireEvent.click(screen.getByRole("button", { name: "Student c" }));
  expect(p.onOpen).toHaveBeenCalledWith("c", ["c", "d", "a", "b"]);
});

it("lists one row per student with no group headings", () => {
  render(<StudentList {...props()} />);
  const items = within(document.querySelector("[data-results-list]") as HTMLElement).getAllByRole("listitem");
  expect(items).toHaveLength(4);
  expect(screen.queryByText(/groupAttention|groupFine/)).not.toBeInTheDocument();
});

it("marks the selected student", () => {
  render(<StudentList {...props({ selected: "c" })} />);
  expect(screen.getByRole("button", { name: "Student c" })).toHaveAttribute("aria-current", "true");
});

it("opens one answer for grading from the paper answer strip", () => {
  const p = props();
  render(<StudentList {...p} />);
  fireEvent.click(screen.getAllByRole("button", { name: /^01 / })[0]);
  expect(p.onOpenCell).toHaveBeenCalledWith("q1", "c");
  expect(p.onOpen).not.toHaveBeenCalled();
});

it("shows the rank for a coding exam with nothing under the name", () => {
  const coding: ResultsData = { ...paper, questions: [question("q1", "A", "coding")],
    students: [student("a", 200, { rank: 1, solved: 1, penalty: 42 })], cells: new Map() };
  render(<StudentList {...props({ data: coding, coding: true, onOpenCell: undefined })} />);
  const row = screen.getByRole("button", { name: "Student a" }).closest("li") as HTMLElement;
  expect(within(row).getByText("1")).toBeInTheDocument();
  expect(within(row).queryByText(/solvedPenalty/)).not.toBeInTheDocument();
  expect(within(row).queryAllByRole("button", { name: /^A / })).toHaveLength(0);
});

it("puts a student without a total last with a dash", () => {
  render(<StudentList {...props()} />);
  const last = screen.getByRole("button", { name: "Student b" }).closest("li") as HTMLElement;
  expect(within(last).getByText("—")).toBeInTheDocument();
});

const rowOf = (name: string) => screen.getByRole("button", { name }).closest("li") as HTMLElement;

it("puts no row of question numbers above the answer squares", () => {
  render(<StudentList {...props()} />);
  expect(document.querySelector("[data-list-head]")).not.toBeInTheDocument();
  expect(screen.queryByText("01")).not.toBeInTheDocument();
});

it("shows the username under the name only when they differ", () => {
  render(<StudentList {...props({ usernames: new Map([["c", "s110"], ["d", "Student d"]]) })} />);
  expect(within(rowOf("Student c")).getByText("s110")).toBeInTheDocument();
  expect(within(rowOf("Student d")).getAllByText("Student d")).toHaveLength(1);
});

it("adds nothing under the name but an open appeal", () => {
  render(<StudentList {...props({ appealing: new Set(["d"]) })} />);
  expect(within(rowOf("Student d")).getByText("examWorkspace.results.appealMark")).toBeInTheDocument();
  expect(within(rowOf("Student a")).queryByText(/appealMark|pendingMark|pendingCount|studentCounts/)).not.toBeInTheDocument();
});

it("shows each total with its share of the full score instead of repeating the full score", () => {
  render(<StudentList {...props()} />);
  expect(within(rowOf("Student c")).getByText("40%")).toBeInTheDocument();
  expect(within(rowOf("Student c")).queryByText(/\/ 250/)).not.toBeInTheDocument();
  expect(within(rowOf("Student b")).queryByText(/%/)).not.toBeInTheDocument();
});

it("drops the share when the full score is 100, where it would repeat the total", () => {
  render(<StudentList {...props({ maxTotal: 100 })} />);
  expect(within(rowOf("Student c")).queryByText(/%/)).not.toBeInTheDocument();
});
