import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuestionTiles } from "./QuestionTiles";
import type { ResultsData, ResultsQuestion } from "./resultsModel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const question = (id: string, label: string, maxScore: number, rate: number | null, counted = true): ResultsQuestion => ({
  id, label, kind: "essay", prompt: "Prompt " + label, maxScore, counted, answered: 1, average: rate === null ? null : rate * maxScore,
  rate, unanswered: 0, zero: 0, distribution: [],
});
const questions = [question("q1", "01", 4, 0.5), question("q2", "02", 4, 0.9), question("q3", "03", 10, 0.7), question("q4", "04", 4, null, false)];
const data: ResultsData = { questions, students: [], cells: new Map() };

function renderTiles(overrides: Partial<Parameters<typeof QuestionTiles>[0]> = {}) {
  const props = { questions, data, openId: null, highlight: null, onHover: vi.fn(), onOpen: vi.fn(), ...overrides };
  render(<QuestionTiles {...props} />);
  return props;
}
const tile = (label: string) => screen.getByRole("button", { name: new RegExp("^" + label + " ") });

it("keeps paper order with uncounted questions last and marks attention", () => {
  renderTiles({ questions: [questions[3], ...questions.slice(0, 3)] });
  expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label")?.slice(0, 2))).toEqual(["01", "02", "03", "04"]);
  expect(tile("01")).toHaveAttribute("data-tone", "attention");
  expect(tile("02")).toHaveAttribute("data-tone", "ramp");
  expect(tile("04")).toHaveAttribute("data-tone", "none");
  expect(screen.getByText("50%")).toBeInTheDocument();
});

it("widens a question worth at least twice the median points", () => {
  renderTiles();
  expect(tile("03").closest("li")?.style.gridColumn).toBe("span 2");
  expect(tile("01").closest("li")?.style.gridColumn).toBe("");
});

it("shows a dash for a question that does not count", () => {
  renderTiles();
  expect(tile("04")).toHaveTextContent("—");
});

it("opens the detail and reports hover", () => {
  const props = renderTiles({ openId: "q2", highlight: "q1" });
  fireEvent.click(tile("01"));
  expect(props.onOpen).toHaveBeenCalledWith("q1");
  fireEvent.mouseEnter(tile("02"));
  expect(props.onHover).toHaveBeenCalledWith("q2");
  expect(tile("02")).toHaveAttribute("aria-current", "true");
  expect(tile("01")).toHaveAttribute("data-hl", "true");
});

it("shows the question kind as an icon instead of words", () => {
  renderTiles();
  expect(within(tile("01")).getByRole("img", { name: "questionType.label.essay" })).toBeInTheDocument();
  expect(within(tile("01")).queryByText("questionType.label.essay")).not.toBeInTheDocument();
});
