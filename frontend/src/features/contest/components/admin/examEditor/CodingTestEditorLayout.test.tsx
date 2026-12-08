import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail, ContestProblemSummary } from "@/core/entities/contest.entity";
import CodingTestEditorLayout from "./CodingTestEditorLayout";

const mocks = vi.hoisted(() => ({
  createContestProblem: vi.fn(),
  duplicateContestProblem: vi.fn(),
  getContest: vi.fn(),
  importContestProblemsFromBank: vi.fn(),
  removeContestProblem: vi.fn(),
  reorderContestProblems: vi.fn(),
  updateContestProblemScore: vi.fn(),
  refreshContest: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  createContestProblem: mocks.createContestProblem,
  duplicateContestProblem: mocks.duplicateContestProblem,
  getContest: mocks.getContest,
  importContestProblemsFromBank: mocks.importContestProblemsFromBank,
  removeContestProblem: mocks.removeContestProblem,
  reorderContestProblems: mocks.reorderContestProblems,
  updateContestProblemScore: mocks.updateContestProblemScore,
}));

vi.mock("@/features/contest/contexts/ContestContext", () => ({
  useContest: () => ({ refreshContest: mocks.refreshContest, loading: false }),
}));

vi.mock("@/shared/contexts", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

vi.mock("@/shared/contexts/PageContextProvider", () => ({
  usePublishPageContext: vi.fn(),
}));

vi.mock("./EmbeddedProblemEditor", () => ({
  default: ({
    contestProblemId,
    orderLabel,
    nextLabel,
    onNavigate,
  }: {
    contestProblemId: string;
    orderLabel: string;
    nextLabel?: string;
    onNavigate?: (dir: "prev" | "next") => void;
  }) => (
    <div data-testid="embedded-editor" data-problem={contestProblemId}>
      <span>{`${orderLabel}. Active Problem`}</span>
      {nextLabel && (
        <button type="button" onClick={() => onNavigate?.("next")}>
          {`下一題 ${nextLabel}`}
        </button>
      )}
    </div>
  ),
}));

vi.mock("./QuestionSourcePanel", () => ({
  default: ({ initialTab }: { initialTab?: string }) => (
    <div data-testid="source-panel-mock" data-initial-tab={initialTab} />
  ),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: unknown, values?: Record<string, unknown>) =>
      typeof fallback === "string"
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""))
        : String(_key),
  }),
}));

const problems: ContestProblemSummary[] = [
  { id: "p1", problemId: "prob1", label: "A", title: "Two Sum", order: 0, maxScore: 100 },
  { id: "p2", problemId: "prob2", label: "B", title: "Valid Parentheses", order: 1, maxScore: 100 },
  { id: "p3", problemId: "prob3", label: "C", title: "Merge Sort", order: 2, maxScore: 100 },
];

const makeContest = (list: ContestProblemSummary[]): ContestDetail =>
  ({
    id: "c1",
    name: "Coding Final",
    contestType: "coding",
    status: "draft",
    problems: list,
    questionEditLocked: false,
  }) as ContestDetail;

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  mocks.createContestProblem.mockResolvedValue({});
  mocks.refreshContest.mockResolvedValue(undefined);
  mocks.getContest.mockResolvedValue(makeContest(problems));
});

describe("CodingTestEditorLayout", () => {
  it("renders starter cards when there are no problems and creates one on click", async () => {
    render(
      <CodingTestEditorLayout
        contestId="c1"
        contest={makeContest([])}
        header={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /直接建立新題目/ }));
    await waitFor(() =>
      expect(mocks.createContestProblem).toHaveBeenCalledWith("c1", { title: "Hello World" }),
    );
  });

  it("mounts only the active problem editor and opens the source drawer on demand", () => {
    render(
      <CodingTestEditorLayout
        contestId="c1"
        contest={makeContest(problems)}
        header={null}
      />,
    );

    const editors = screen.getAllByTestId("embedded-editor");
    expect(editors).toHaveLength(1);
    expect(editors[0]).toHaveAttribute("data-problem", "p1");
    expect(screen.queryByTestId("source-panel-mock")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "下一題 B" }));
    expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p2");

    fireEvent.click(screen.getByTestId("contest-editor-open-source"));
    expect(screen.getByTestId("source-panel-mock")).toHaveAttribute("data-initial-tab", "add");
  });
});
