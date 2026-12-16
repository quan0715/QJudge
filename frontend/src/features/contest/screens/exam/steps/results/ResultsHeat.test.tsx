import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { cellKey, type ResultsCell, type ResultsData, type ResultsQuestion } from "./resultsModel";
import { ResultsHeat } from "./ResultsHeat";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + Object.values(values).join(" · ") : key) }),
}));

const question = (id: string, label: string, maxScore: number): ResultsQuestion => ({
  id, label, maxScore, kind: "essay", prompt: "", counted: true, answered: 0, average: null, rate: null, distribution: [],
});

function data(questions: ResultsQuestion[], students: ResultsData["students"], cells: Record<string, ResultsCell>): ResultsData {
  return { questions, students, cells: new Map(Object.entries(cells)) };
}

const paperData = data(
  [{ ...question("q1", "01", 4), kind: "essay" }],
  [{ id: "2", name: "學生 2", rank: null, total: 3 }, { id: "9", name: "學生 9", rank: null, total: null }],
  {
    [cellKey("q1", "2")]: { score: 3, max: 4, answered: true },
    [cellKey("q1", "9")]: { score: null, max: 4, answered: false },
  },
);

const noop = () => {};
const cellsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("tbody [data-tone]")].map((cell) => [cell.getAttribute("data-tone"), cell.textContent]);

it("writes the score inside each paper cell and marks ungraded answers", () => {
  const withUngraded = data(paperData.questions, [...paperData.students, { id: "5", name: "學生 5", rank: null, total: 0 }],
    { ...Object.fromEntries(paperData.cells), [cellKey("q1", "5")]: { score: null, max: 4, answered: true } });
  const { container } = render(<ResultsHeat data={withUngraded} onOpenQuestion={noop} onOpenStudent={noop} />);
  expect(cellsOf(container)).toEqual([["ungraded", "?"], ["scored", "3"], ["empty", "—"]]);
  expect(screen.getByRole("columnheader", { name: /01.*examWorkspace\.results\.points/ })).toBeInTheDocument();
});

it("orders columns by score rate when asked", () => {
  const rated = { ...paperData, questions: [{ ...paperData.questions[0], rate: 0.9 }, { ...paperData.questions[0], id: "q2", label: "02", rate: 0.3 }] };
  render(<ResultsHeat data={rated} onOpenQuestion={noop} onOpenStudent={noop} />);
  const headers = () => [...document.querySelectorAll("thead th b")].map((cell) => cell.textContent);
  expect(headers()).toEqual(["01", "02"]);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.columnsByRate" }));
  expect(headers()).toEqual(["02", "01"]);
});

it("colours a paper score by the grade band of its share of the points", () => {
  const { container } = render(<ResultsHeat data={paperData} onOpenQuestion={noop} onOpenStudent={noop} />);
  expect(container.querySelector("tbody [data-tone=scored]")).toHaveAttribute("data-grade", "pass");
});

it("reports hover on a student row", () => {
  const onHover = vi.fn();
  render(<ResultsHeat data={paperData} onOpenQuestion={noop} onOpenStudent={noop} onHover={onHover} highlight="2" />);
  const row = screen.getByRole("button", { name: "學生 2" }).closest("tr") as HTMLElement;
  expect(row).toHaveAttribute("data-hl", "true");
  fireEvent.mouseEnter(row);
  expect(onHover).toHaveBeenCalledWith("2");
});

it("routes header, student and cell clicks", () => {
  const onJump = vi.fn();
  const onOpenStudent = vi.fn();
  const onOpenCell = vi.fn();
  render(<ResultsHeat data={paperData} onOpenQuestion={onJump} onOpenStudent={onOpenStudent} onOpenCell={onOpenCell} />);
  fireEvent.click(screen.getByRole("button", { name: /^01/ }));
  fireEvent.click(screen.getByRole("button", { name: "學生 2" }));
  fireEvent.click(screen.getByRole("button", { name: /學生 2 · 01/ }));
  expect(onJump).toHaveBeenCalledWith("q1");
  expect(onOpenStudent).toHaveBeenCalledWith("2");
  expect(onOpenCell).toHaveBeenCalledWith("q1", "2");
});

it("renders only headers when nobody has submitted", () => {
  render(<ResultsHeat data={{ ...paperData, students: [] }} onOpenQuestion={noop} onOpenStudent={noop} />);
  expect(screen.getAllByRole("row")).toHaveLength(1);
});

it("shows a question that does not count as unanswered", () => {
  const uncounted = { ...paperData, questions: [{ ...paperData.questions[0], counted: false }] };
  const { container } = render(<ResultsHeat data={uncounted} onOpenQuestion={noop} onOpenStudent={noop} />);
  expect(cellsOf(container)[0]).toEqual(["empty", "—"]);
});

it("widens each question's column by its points once the teacher weighs them", () => {
  const weighed = data(
    [{ ...question("q1", "01", 4), kind: "essay" }, { ...question("q2", "02", 10), kind: "essay" }],
    [{ id: "2", name: "學生 2", rank: null, total: 13 }],
    {
      [cellKey("q1", "2")]: { score: 3, max: 4, answered: true },
      [cellKey("q2", "2")]: { score: 10, max: 10, answered: true },
    },
  );
  render(<ResultsHeat data={weighed} onOpenQuestion={noop} onOpenStudent={noop} />);
  const header = (label: string) => screen.getByRole("button", { name: new RegExp("^" + label) }).closest("th")!;
  expect(header("01")).toHaveStyle({ width: "50px" });
  const widths = within(screen.getByRole("group", { name: "examWorkspace.results.columnWidth" }));
  expect(widths.getByRole("button", { name: "examWorkspace.results.columnsEqual" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(widths.getByRole("button", { name: "examWorkspace.results.columnsWeighted" }));
  expect(header("01")).toHaveStyle({ width: "28px" });
  expect(header("02")).toHaveStyle({ width: "71px" });
});

const twoQuestions = { ...paperData, questions: [question("q1", "A", 50), question("q2", "B", 50)] };

function withScrollerWidth(width: number, run: () => void) {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() { return (this as HTMLElement).hasAttribute("data-heat-scroller") ? width : 0; },
  });
  try { run(); } finally { if (original) Object.defineProperty(HTMLElement.prototype, "clientWidth", original); }
}

it("fits the question columns into the page without a sideways scrollbar", () => {
  withScrollerWidth(100, () => {
    render(<ResultsHeat data={twoQuestions} onOpenQuestion={noop} onOpenStudent={noop} />);
    const header = screen.getByRole("button", { name: /^A/ }).closest("th")!;
    expect(header).toHaveStyle({ width: "40px" });
    expect(document.querySelector("[data-heat-scroller]")).not.toHaveAttribute("data-overflow");
  });
});

it("scrolls sideways only when the narrowest columns still do not fit", () => {
  withScrollerWidth(80, () => {
    render(<ResultsHeat data={twoQuestions} onOpenQuestion={noop} onOpenStudent={noop} />);
    expect(screen.getByRole("button", { name: /^A/ }).closest("th")).toHaveStyle({ width: "34px" });
    expect(document.querySelector("[data-heat-scroller]")).toHaveAttribute("data-overflow", "true");
  });
});
