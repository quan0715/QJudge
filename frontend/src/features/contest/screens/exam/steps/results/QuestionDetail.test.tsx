import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ResultsQuestion } from "./resultsModel";
import { QuestionDetail } from "./QuestionDetail";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const choiceQuestion: ResultsQuestion = {
  id: "q1", label: "01", kind: "single_choice", prompt: "Which is fastest?", maxScore: 4, counted: true,
  answered: 2, average: 2, rate: 0.5, unanswered: 1, zero: 1,
  distribution: [{ label: "A", count: 1, correct: false }, { label: "B", count: 1, correct: true }, { label: "unanswered", count: 0 }],
};
const hardQuestion: ResultsQuestion = { ...choiceQuestion, id: "q2", label: "02", prompt: "Hard one", average: 1, rate: 0.25, unanswered: 0, zero: 3 };


const renderDetail = (question: ResultsQuestion) => render(<QuestionDetail question={question} onShow={() => {}} />);

it("steps to the neighbouring questions and closes", () => {
  const onShow = vi.fn();
  render(<QuestionDetail question={choiceQuestion} next={hardQuestion} onShow={onShow} />);
  const panel = screen.getByRole("dialog");
  expect(within(panel).getByText("Which is fastest?")).toBeVisible();
  expect(within(panel).getByText("B ✓")).toBeVisible();
  expect(within(panel).getByRole("meter", { name: "B · statistics.correctAnswer" })).toHaveAttribute("aria-valuenow", "50");
  expect(within(panel).getByRole("meter", { name: "A" })).toHaveAttribute("aria-valuenow", "50");
  expect(within(panel).getByRole("button", { name: "examWorkspace.results.previousQuestion" })).toBeDisabled();
  fireEvent.click(within(panel).getByRole("button", { name: "examWorkspace.results.nextQuestion" }));
  expect(onShow).toHaveBeenLastCalledWith("q2");
  fireEvent.click(within(panel).getByRole("button", { name: "examWorkspace.results.closeDetail" }));
  expect(onShow).toHaveBeenLastCalledWith(null);
});

it("shows zero percent rather than dividing by zero when nobody answered", () => {
  renderDetail({ ...choiceQuestion, answered: 0, average: null, rate: null, respondents: undefined,
    distribution: [{ label: "A", count: 0 }, { label: "unanswered", count: 0 }] });
  expect(within(screen.getByRole("dialog")).getAllByText("0%")).toHaveLength(2);
});

it("takes multiple-choice shares over students, not over picks", () => {
  renderDetail({ ...choiceQuestion, kind: "multiple_choice", respondents: 2,
    distribution: [{ label: "A", count: 2, correct: true }, { label: "B", count: 1 }, { label: "unanswered", count: 0 }] });
  const panel = screen.getByRole("dialog");
  expect(within(panel).getByText("100%")).toBeVisible();
  expect(within(panel).getByText("50%")).toBeVisible();
});

it("draws short answers as grouped answers instead of bars", () => {
  renderDetail({ ...choiceQuestion, kind: "short_answer", distribution: [],
    answerGroups: { full: [{ text: "18", count: 2 }], partial: [], zero: [], ungraded: 0, unanswered: 0 } });
  expect(within(screen.getByRole("dialog")).getByRole("list", { name: "examWorkspace.results.full" })).toBeVisible();
});

it("colours each coding result by what it means", () => {
  renderDetail({ ...choiceQuestion, kind: "coding", respondents: undefined, distribution: [
    { label: "AC", count: 2, correct: true }, { label: "TLE", count: 1, tone: "warning" }, { label: "WA", count: 1, tone: "danger" }, { label: "notSubmitted", count: 1 },
  ] });
  const panel = screen.getByRole("dialog");
  const meters = within(panel).getAllByRole("meter");
  expect(meters.map((meter) => meter.closest("[data-tone]")?.getAttribute("data-tone"))).toEqual(["success", "warning", "danger", "muted"]);
  expect(meters.map((meter) => meter.getAttribute("aria-valuenow"))).toEqual(["40", "20", "20", "20"]);
});

it.each([199, 200])("reports the same visible and accessible share for %i pending answers out of 200", (count) => {
  renderDetail({ ...choiceQuestion, respondents: 200, distribution: [{ label: "pending", count, pending: true }] });
  expect(screen.getByRole("meter", { name: "pending" })).toHaveAttribute("aria-valuenow", "100");
  expect(screen.getByText("100%")).toBeVisible();
});
