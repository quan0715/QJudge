import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ResultsQuestion } from "./resultsModel";
import { ResultsOverview } from "./ResultsOverview";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const choiceQuestion: ResultsQuestion = {
  id: "q1", label: "01", kind: "single_choice", prompt: "Which is fastest?", maxScore: 4, counted: true,
  answered: 2, average: 2, rate: 0.5, unanswered: 1, zero: 1,
  distribution: [{ label: "A", count: 1, correct: false }, { label: "B", count: 1, correct: true }, { label: "unanswered", count: 0 }],
};
const hardQuestion: ResultsQuestion = { ...choiceQuestion, id: "q2", label: "02", prompt: "Hard one", average: 1, rate: 0.25, unanswered: 0, zero: 3 };

const rowLabels = () => screen.getAllByRole("button", { name: /^0\d / }).map((row) => row.getAttribute("aria-label")?.slice(0, 2));

it("lists every question as one row with its average, score rate and non-zero counts", () => {
  render(<ResultsOverview questions={[choiceQuestion, hardQuestion]} focus={null} />);
  const row = screen.getByRole("button", { name: /^01 / });
  expect(within(row).getByText("Which is fastest?")).toBeVisible();
  expect(within(row).getByText("2 / 4")).toBeVisible();
  expect(within(row).getByText("50%")).toBeVisible();
  expect(within(row).getByText(/unansweredCount.*"count":1/)).toBeVisible();
  expect(within(row).getByText(/zeroCount.*"count":1/)).toBeVisible();

  const rowTwo = screen.getByRole("button", { name: /^02 / });
  expect(within(rowTwo).queryByText(/unansweredCount/)).toBeNull();
  expect(within(rowTwo).getByText(/zeroCount.*"count":3/)).toBeVisible();
});

it("puts the lowest score rate first and re-sorts on request", () => {
  render(<ResultsOverview questions={[choiceQuestion, hardQuestion]} focus={null} />);
  expect(rowLabels()).toEqual(["02", "01"]);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.sort.order" }));
  expect(screen.getByRole("button", { name: "examWorkspace.results.sort.order" })).toHaveAttribute("aria-pressed", "true");
  expect(rowLabels()).toEqual(["01", "02"]);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.sort.unanswered" }));
  expect(rowLabels()).toEqual(["01", "02"]);
});

it("colours the bar by how well the class scored", () => {
  const { container } = render(<ResultsOverview questions={[choiceQuestion, hardQuestion, { ...choiceQuestion, id: "q3", label: "03", rate: 0.9 }]} focus={null} />);
  expect([...container.querySelectorAll("[aria-hidden=true][data-tone]")].map((bar) => bar.getAttribute("data-tone"))).toEqual(["low", "mid", "high"]);
});

it("shows a dash for questions that do not count", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, counted: false, average: null, rate: null }]} focus={null} />);
  expect(within(screen.getByRole("button", { name: /^01 / })).getAllByText("—")).toHaveLength(2);
});

it("previews a markdown prompt on one line without code fences", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, prompt: "Read:\n```cpp\nint x = (1 + 2) * 3;\n```" }]} focus={null} />);
  expect(screen.getByText("Read: int x = (1 + 2) * 3;")).toBeVisible();
});

it("opens a question's full breakdown in a side panel and steps through the list", () => {
  render(<ResultsOverview questions={[choiceQuestion, hardQuestion]} focus={null} />);
  fireEvent.click(screen.getByRole("button", { name: /^01 / }));
  const panel = screen.getByRole("dialog");
  expect(within(panel).getByText("B ✓")).toBeVisible();
  expect(within(panel).getAllByText("50%")).toHaveLength(2);
  expect(screen.getByRole("button", { name: /^01 / })).toHaveAttribute("aria-current", "true");
  fireEvent.click(within(panel).getByRole("button", { name: "examWorkspace.results.previousQuestion" }));
  expect(within(screen.getByRole("dialog")).getByText("Hard one")).toBeVisible();
  expect(within(screen.getByRole("dialog")).getByRole("button", { name: "examWorkspace.results.previousQuestion" })).toBeDisabled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "examWorkspace.results.closeDetail" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("opens the question another view asks for", () => {
  const { rerender } = render(<ResultsOverview questions={[choiceQuestion, hardQuestion]} focus={null} />);
  rerender(<ResultsOverview questions={[choiceQuestion, hardQuestion]} focus={{ id: "q1" }} />);
  expect(within(screen.getByRole("dialog")).getByText("Which is fastest?")).toBeVisible();
});

it("shows zero percent rather than dividing by zero when nobody answered", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, answered: 0, average: null, rate: null, respondents: undefined,
    distribution: [{ label: "A", count: 0 }, { label: "unanswered", count: 0 }] }]} focus={{ id: "q1" }} />);
  expect(within(screen.getByRole("dialog")).getAllByText("0%")).toHaveLength(2);
});

it("takes multiple-choice shares over students, not over picks", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, kind: "multiple_choice", respondents: 2,
    distribution: [{ label: "A", count: 2, correct: true }, { label: "B", count: 1 }, { label: "unanswered", count: 0 }] }]} focus={{ id: "q1" }} />);
  const panel = screen.getByRole("dialog");
  expect(within(panel).getByText("100%")).toBeVisible();
  expect(within(panel).getByText("50%")).toBeVisible();
});

it("draws short answers in the panel as grouped answers instead of bars", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, kind: "short_answer", distribution: [],
    answerGroups: { full: [{ text: "18", count: 2 }], partial: [], zero: [], ungraded: 0, unanswered: 0 } }]} focus={{ id: "q1" }} />);
  expect(within(screen.getByRole("dialog")).getByRole("list", { name: "examWorkspace.results.full" })).toBeVisible();
});

it("colours each coding result in the panel by what it means", () => {
  render(<ResultsOverview questions={[{ ...choiceQuestion, kind: "coding", respondents: undefined, distribution: [
    { label: "AC", count: 2, correct: true }, { label: "TLE", count: 1, tone: "warning" }, { label: "WA", count: 1, tone: "danger" }, { label: "notSubmitted", count: 1 },
  ] }]} focus={{ id: "q1" }} />);
  const panel = screen.getByRole("dialog");
  expect([...panel.querySelectorAll("i[data-tone]")].map((fill) => fill.getAttribute("data-tone"))).toEqual(["muted", "warning", "danger", "muted"]);
});
