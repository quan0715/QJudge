import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ResultsQuestion } from "./resultsModel";
import { ResultsOverview } from "./ResultsOverview";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const choiceQuestion: ResultsQuestion = {
  id: "q1", label: "01", kind: "single_choice", prompt: "Which is fastest?", maxScore: 4, counted: true,
  answered: 2, average: 2, rate: 0.5,
  distribution: [{ label: "A", count: 1, correct: false }, { label: "B", count: 1, correct: true }, { label: "unanswered", count: 0 }],
};

it("summarizes each question and marks the correct answer", () => {
  render(<ResultsOverview questions={[choiceQuestion]} highlightId={null} />);
  expect(screen.getByText("01")).toBeVisible();
  expect(screen.getByText("B ✓")).toBeVisible();
  expect(screen.getAllByText("50%")).toHaveLength(2);
  expect(screen.getByText(/averageLine.*"rate":50/)).toBeVisible();
});

it("expands a prompt that overflows two lines", () => {
  const scrollHeight = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(120);
  const clientHeight = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(48);
  render(<ResultsOverview questions={[choiceQuestion]} highlightId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.expandPrompt" }));
  expect(screen.getByRole("button", { name: "examWorkspace.results.collapsePrompt" })).toBeVisible();
  scrollHeight.mockRestore();
  clientHeight.mockRestore();
});

it("offers no expand button for a prompt that fits", () => {
  render(<ResultsOverview questions={[choiceQuestion]} highlightId={null} />);
  expect(screen.queryByRole("button", { name: "examWorkspace.results.expandPrompt" })).toBeNull();
});

it("marks the highlighted question", () => {
  const { container } = render(<ResultsOverview questions={[choiceQuestion]} highlightId="q1" />);
  expect(container.querySelector("#results-question-q1")).toHaveAttribute("data-highlight", "true");
});

it("shows a dash for questions that do not count", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, counted: false, average: null, rate: null }]} highlightId={null} />);
  expect(screen.getByText("—")).toBeVisible();
});

it("shows zero percent rather than dividing by zero when nobody answered", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, answered: 0, average: null, rate: null,
    distribution: [{ label: "A", count: 0 }, { label: "unanswered", count: 0 }] }]} highlightId={null} />);
  expect(screen.getAllByText("0%")).toHaveLength(2);
});

it("previews a markdown prompt without code fences", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, prompt: "Read:\n```cpp\nint x = (1 + 2) * 3;\n```" }]} highlightId={null} />);
  expect(screen.getByText("Read: int x = (1 + 2) * 3;")).toBeVisible();
});

it("takes multiple-choice shares over students, not over picks", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, kind: "multiple_choice", respondents: 2,
    distribution: [{ label: "A", count: 2, correct: true }, { label: "B", count: 1 }, { label: "unanswered", count: 0 }] }]} highlightId={null} />);
  expect(screen.getByText("100%")).toBeVisible();
  expect(screen.getByText("50%")).toBeVisible();
});

it("draws short answers as grouped answers instead of bars", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, kind: "short_answer", distribution: [],
    answerGroups: { full: [{ text: "18", count: 2 }], partial: [], zero: [], ungraded: 0, unanswered: 0 } }]} highlightId={null} />);
  expect(screen.getByRole("list", { name: "examWorkspace.results.full" })).toBeVisible();
  expect(screen.queryByText("50%")).toBeNull();
});
