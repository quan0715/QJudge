import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StudentList } from "./StudentList";
import { StudentTiles } from "./StudentTiles";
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
    onHover: vi.fn(), onOpen: vi.fn(), onOpenCell: vi.fn(), ...overrides };
}
const names = () => screen.getAllByRole("button", { name: /^Student / }).map((button) => button.getAttribute("aria-label"));

it("orders students low to high and opens one with that order", () => {
  const p = props();
  render(<StudentList {...p} />);
  expect(names()).toEqual(["Student c", "Student d", "Student a", "Student b"]);
  fireEvent.click(screen.getByRole("button", { name: "Student c" }));
  expect(p.onOpen).toHaveBeenCalledWith("c", ["c", "d", "a", "b"]);
});

it("splits the list at 60% of a 250 maximum", () => {
  render(<StudentList {...props()} />);
  const items = within(document.querySelector("[data-results-list]") as HTMLElement).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent(/groupAttention.*"count":1/);
  expect(items[2]).toHaveTextContent(/groupFine.*"count":2/);
  expect(within(items[3]).getByRole("button", { name: "Student d" })).toBeInTheDocument();
});

it("marks an appeal, a pending grade and the selected student", () => {
  render(<StudentList {...props({ appealing: new Set(["d"]), selected: "c" })} />);
  expect(screen.getAllByRole("img", { name: "examWorkspace.results.appealMark" })).toHaveLength(1);
  expect(screen.getAllByRole("img", { name: "examWorkspace.results.pendingMark" })).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Student c" })).toHaveAttribute("aria-current", "true");
});

it("opens one answer for grading from the paper answer strip", () => {
  const p = props();
  render(<StudentList {...p} />);
  fireEvent.click(screen.getAllByRole("button", { name: /^01 / })[0]);
  expect(p.onOpenCell).toHaveBeenCalledWith("q1", "c");
  expect(p.onOpen).not.toHaveBeenCalled();
});

it("shows rank, solved and penalty for a coding exam", () => {
  const coding: ResultsData = { ...paper, questions: [question("q1", "A", "coding")],
    students: [student("a", 200, { rank: 1, solved: 1, penalty: 42 })], cells: new Map() };
  render(<StudentList {...props({ data: coding, coding: true, onOpenCell: undefined })} />);
  const row = screen.getByRole("button", { name: "Student a" }).closest("li") as HTMLElement;
  expect(within(row).getByText("1")).toBeInTheDocument();
  expect(within(row).getByText(/solvedPenalty.*"solved":1.*"total":1.*"penalty":42/)).toBeInTheDocument();
  expect(within(row).queryAllByRole("button", { name: /^A / })).toHaveLength(0);
});

it("puts a student without a total last with a dash", () => {
  render(<StudentList {...props()} />);
  const last = screen.getByRole("button", { name: "Student b" }).closest("li") as HTMLElement;
  expect(within(last).getByText("—")).toBeInTheDocument();
});

it("lists the same order as tiles with the total in ink", () => {
  const p = props({ appealing: new Set(["a"]), highlight: "d" });
  render(<StudentTiles {...p} />);
  expect(names()).toEqual(["Student c", "Student d", "Student a", "Student b"]);
  expect(screen.getByRole("button", { name: "Student c" })).toHaveTextContent("100");
  expect(screen.getByRole("button", { name: "Student d" })).toHaveAttribute("data-hl", "true");
  expect(screen.getByRole("button", { name: "Student c" })).toHaveAttribute("data-tone", "attention");
  fireEvent.mouseEnter(screen.getByRole("button", { name: "Student a" }));
  expect(p.onHover).toHaveBeenCalledWith("a");
  fireEvent.click(screen.getByRole("button", { name: "Student a" }));
  expect(p.onOpen).toHaveBeenCalledWith("a", ["c", "d", "a", "b"]);
});
