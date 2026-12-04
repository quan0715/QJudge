import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { cellKey, type ResultsCell, type ResultsData, type ResultsQuestion } from "./resultsModel";
import { ResultsGrid } from "./ResultsGrid";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + Object.values(values).join(" · ") : key) }),
}));

const question = (id: string, label: string, maxScore: number): ResultsQuestion => ({
  id, label, maxScore, kind: "coding", prompt: "", counted: true, answered: 0, average: null, rate: null, distribution: [],
});

function data(questions: ResultsQuestion[], students: ResultsData["students"], cells: Record<string, ResultsCell>): ResultsData {
  return { questions, students, cells: new Map(Object.entries(cells)) };
}

const codingData = data(
  [question("p1", "A", 50), question("p2", "B", 50)],
  [
    { id: "u1", name: "學生 1", rank: 1, total: 100 },
    { id: "u2", name: "學生 2", rank: 2, total: 50 },
    { id: "u3", name: "學生 3", rank: 2, total: 50 },
  ],
  {
    [cellKey("p1", "u1")]: { score: 50, max: 50, status: "AC", tries: 1, pending: false, answered: true },
    [cellKey("p2", "u1")]: { score: 50, max: 50, status: "AC", tries: 2, pending: false, answered: true },
    [cellKey("p1", "u2")]: { score: 0, max: 50, status: "WA", tries: 3, pending: false, answered: true },
    [cellKey("p2", "u2")]: { score: 50, max: 50, status: "AC", tries: 1, pending: false, answered: true },
    [cellKey("p1", "u3")]: { score: 0, max: 50, pending: true, tries: 1, answered: true },
    [cellKey("p2", "u3")]: { score: null, max: 50, answered: false },
  },
);

const paperData = data(
  [{ ...question("q1", "01", 4), kind: "essay" }],
  [{ id: "2", name: "學生 2", rank: null, total: 3 }, { id: "9", name: "學生 9", rank: null, total: null }],
  {
    [cellKey("q1", "2")]: { score: 3, max: 4, answered: true },
    [cellKey("q1", "9")]: { score: null, max: 4, answered: false },
  },
);

const noop = () => {};

it("orders students as given and shows ranks for coding", () => {
  render(<ResultsGrid data={codingData} mode="table" ranked onJump={noop} onOpenStudent={noop} />);
  const rows = screen.getAllByRole("row").slice(1);
  expect(within(rows[0]).getAllByRole("cell")[0]).toHaveTextContent("1");
  expect(within(rows[2]).getAllByRole("cell")[0]).toHaveTextContent("2");
  expect(within(rows[2]).getByRole("button", { name: "學生 3" })).toBeVisible();
});

it("shows failure codes, pending and missing answers in the table", () => {
  render(<ResultsGrid data={codingData} mode="table" ranked onJump={noop} onOpenStudent={noop} />);
  expect(screen.getByText("WA")).toBeVisible();
  expect(screen.getByText("examWorkspace.results.pending")).toBeVisible();
  expect(screen.getByText("—")).toBeVisible();
});

it("leaves cells blank for students who never submitted", () => {
  render(<ResultsGrid data={paperData} mode="table" ranked={false} onJump={noop} onOpenStudent={noop} />);
  const lastRow = screen.getAllByRole("row").at(-1)!;
  expect(within(lastRow).queryByText("—")).toBeNull();
});

it("describes a heat cell with result and tries", () => {
  render(<ResultsGrid data={codingData} mode="heat" ranked onJump={noop} onOpenStudent={noop} />);
  expect(screen.getByTitle(/學生 2 · A · WA · 0 · 50 · 3/)).toBeInTheDocument();
  expect(screen.getByText("examWorkspace.results.legendPending")).toBeVisible();
});

it("routes header, student and cell clicks", () => {
  const onJump = vi.fn();
  const onOpenStudent = vi.fn();
  const onOpenCell = vi.fn();
  render(<ResultsGrid data={paperData} mode="heat" ranked={false} onJump={onJump} onOpenStudent={onOpenStudent} onOpenCell={onOpenCell} />);
  fireEvent.click(screen.getByRole("button", { name: "01" }));
  fireEvent.click(screen.getByRole("button", { name: "學生 2" }));
  fireEvent.click(screen.getByRole("button", { name: /學生 2 · 01/ }));
  expect(onJump).toHaveBeenCalledWith("q1");
  expect(onOpenStudent).toHaveBeenCalledWith("2");
  expect(onOpenCell).toHaveBeenCalledWith("q1", "2");
});

it("renders only headers when nobody has submitted", () => {
  render(<ResultsGrid data={{ ...paperData, students: [] }} mode="table" ranked={false} onJump={noop} onOpenStudent={noop} />);
  expect(screen.getAllByRole("row")).toHaveLength(1);
});

it("shows a question that does not count as unanswered", () => {
  const uncounted = { ...paperData, questions: [{ ...paperData.questions[0], counted: false }] };
  const { container, unmount } = render(<ResultsGrid data={uncounted} mode="heat" ranked={false} onJump={vi.fn()} onOpenStudent={vi.fn()} />);
  expect(container.querySelector("tbody [data-tone]")).toHaveAttribute("data-tone", "empty");
  unmount();
  render(<ResultsGrid data={uncounted} mode="table" ranked={false} onJump={vi.fn()} onOpenStudent={vi.fn()} />);
  expect(within(screen.getAllByRole("row")[1]).getByText("—")).toBeInTheDocument();
});
