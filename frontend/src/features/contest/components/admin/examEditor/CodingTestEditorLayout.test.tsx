import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail, ContestProblemSummary } from "@/core/entities/contest.entity";
import { ExamEditGuard } from "@/features/contest/screens/exam/ExamEditGuard";
import { AppShell } from "@/shared/ui/kit";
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

    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    expect(screen.getByTestId("source-panel-mock")).toHaveAttribute("data-initial-tab", "add");
    expect(screen.getByRole("button", { name: "新增題目" })).toHaveAttribute("aria-expanded", "true");
  });

  it("lists the problems in the shared question list and saves a move", async () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} header={null} />);

    const list = screen.getByRole("navigation", { name: "題目" });
    expect(screen.getByRole("navigation", { name: "題目工具" })).toHaveTextContent("滿分 300");
    expect(list).toHaveTextContent("Valid Parentheses");

    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    await waitFor(
      () =>
        expect(mocks.reorderContestProblems).toHaveBeenCalledWith("c1", [
          { id: "p2", order: 0 },
          { id: "p1", order: 1 },
          { id: "p3", order: 2 },
        ]),
      { timeout: 2000 },
    );
  });

  it("shows each problem's score on its row", () => {
    const scored = [problems[0], { ...problems[1], maxScore: 40 }, { ...problems[2], maxScore: undefined }];
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(scored)} header={null} />);
    const row = (key: string) => document.querySelector<HTMLElement>(`[data-row-key="${key}"]`)!;
    expect(within(row("p2")).getByText("40")).toBeVisible();
    expect(within(row("p3")).getByText("100")).toBeVisible();
    expect(screen.getByRole("navigation", { name: "題目工具" })).toHaveTextContent("滿分 240");
  });

  it("lets a teacher open the question sources while editing is guarded", () => {
    const onAttempt = vi.fn();
    render(
      <ExamEditGuard active onAttempt={onAttempt}>
        <CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} header={null} />
      </ExamEditGuard>,
    );
    const add = screen.getByRole("button", { name: "新增題目" });
    fireEvent.pointerDown(add);
    fireEvent.click(add);
    expect(onAttempt).not.toHaveBeenCalled();
    expect(screen.getByTestId("source-panel-mock")).toBeVisible();
  });

  it("shows the problem list as the sidebar's second level in the exam workspace", () => {
    render(
      <AppShell sidebar={<a href="/prepare">準備</a>}>
        <CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} header={null} workspace />
      </AppShell>,
    );
    const list = screen.getByRole("complementary", { name: "題目" });
    expect(screen.getByRole("heading", { name: "題目編輯" })).toBeVisible();
    expect(screen.getByRole("main", { name: "題目編輯" })).not.toContainElement(list);
  });
});
