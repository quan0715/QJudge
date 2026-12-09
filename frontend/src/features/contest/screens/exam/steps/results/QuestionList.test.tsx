import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuestionList } from "./QuestionList";
import { cellKey, type ResultsData, type ResultsQuestion } from "./resultsModel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => (values ? key + " " + JSON.stringify(values) : key) }),
}));

const base: ResultsQuestion = {
  id: "q1", label: "01", kind: "single_choice", prompt: "Which is fastest?", maxScore: 4, counted: true,
  answered: 1, average: 2, rate: 0.5, unanswered: 1, zero: 0, distribution: [],
};
const questions = [base, { ...base, id: "q2", label: "02", prompt: "Easy one", average: 3.6, rate: 0.9, unanswered: 0 },
  { ...base, id: "q3", label: "03", prompt: "Hard one", average: 1, rate: 0.25, unanswered: 2 }];
const data: ResultsData = {
  questions,
  students: [{ id: "a", name: "a", rank: null, total: 4 }, { id: "b", name: "b", rank: null, total: 0 }],
  cells: new Map([[cellKey("q1", "a"), { score: 4, max: 4, answered: true }]]),
};

function renderList(overrides: Partial<Parameters<typeof QuestionList>[0]> = {}) {
  const props = { questions, data, openId: null, highlight: null, onHover: vi.fn(), onOpen: vi.fn(), ...overrides };
  render(<QuestionList {...props} />);
  return props;
}
const rowLabels = () => screen.getAllByRole("button", { name: /^0\d / }).map((row) => row.getAttribute("aria-label")?.slice(0, 2));

it("sorts by score rate and splits the list at the attention line", () => {
  renderList();
  expect(rowLabels()).toEqual(["03", "01", "02"]);
  const items = within(document.querySelector("[data-results-list]") as HTMLElement).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent(/groupAttention.*"count":2/);
  expect(items[3]).toHaveTextContent(/groupFine.*"count":1/);
});

it("drops the split for other sorts", () => {
  renderList();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.sort.order" }));
  expect(rowLabels()).toEqual(["01", "02", "03"]);
  expect(screen.queryByText(/groupAttention/)).toBeNull();
});

it("shows each question's average, rate and outcome counts", () => {
  renderList();
  const row = screen.getByRole("button", { name: /^01 / });
  expect(within(row).getByText("2 / 4")).toBeVisible();
  expect(within(row).getByText("50%")).toBeVisible();
  expect(within(row).getByText(/outcomeCounts.*"full":1.*"zero":0.*"blank":1/)).toBeVisible();
});

it("previews a markdown prompt on one line without code fences", () => {
  renderList({ questions: [{ ...base, prompt: "Read:\n```cpp\nint x = 1;\n```" }] });
  expect(screen.getByText("Read: int x = 1;")).toBeVisible();
});

it("opens the detail and marks the open row", () => {
  const props = renderList({ openId: "q2" });
  fireEvent.click(screen.getByRole("button", { name: /^01 / }));
  expect(props.onOpen).toHaveBeenCalledWith("q1");
  expect(screen.getByRole("button", { name: /^02 / })).toHaveAttribute("aria-current", "true");
});

it("shows a dash for a question that does not count", () => {
  renderList({ questions: [{ ...base, counted: false, average: null, rate: null }] });
  expect(within(screen.getByRole("button", { name: /^01 / })).getAllByText("—")).toHaveLength(2);
});
