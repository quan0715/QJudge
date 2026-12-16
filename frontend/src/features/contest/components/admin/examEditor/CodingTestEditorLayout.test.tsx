import { fireEvent, render as renderUI, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail, ContestProblemSummary } from "@/core/entities/contest.entity";
import { ExamEditGuard } from "@/features/contest/screens/exam/ExamEditGuard";
import { AppShell } from "@/shared/ui/kit";
import CodingTestEditorLayout from "./CodingTestEditorLayout";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";

vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainPlan: async () => ({ revision: 1, domains: [{ name: "Loops", questions: ["p1", "p3"] }] }),
}));

function render(ui: React.ReactElement) {
  const client = new QueryClient();
  return renderUI(ui, { wrapper: ({ children }) => (
    <QueryClientProvider client={client}><ThemeProvider>{children}</ThemeProvider></QueryClientProvider>
  ) });
}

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
  discardPending: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  createContestProblem: mocks.createContestProblem,
  duplicateContestProblem: mocks.duplicateContestProblem,
  getContest: mocks.getContest,
  getContestTranslations: () => Promise.resolve({ can_edit: true, questions: [] }),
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
    onDelete,
    listSaveStatus,
  }: {
    contestProblemId: string;
    orderLabel: string;
    nextLabel?: string;
    onNavigate?: (dir: "prev" | "next") => void;
    onDelete?: (discardPending?: () => void) => void;
    listSaveStatus?: string;
  }) => (
    <div data-testid="embedded-editor" data-problem={contestProblemId} data-list-status={listSaveStatus}>
      <span>{`${orderLabel}. Active Problem`}</span>
      <button type="button" onClick={() => onDelete?.(mocks.discardPending)}>mock delete</button>
      {nextLabel && (
        <button type="button" onClick={() => onNavigate?.("next")}>
          {`下一題 ${nextLabel}`}
        </button>
      )}
    </div>
  ),
}));

vi.mock("./QuestionBankImportModal", () => ({
  default: ({
    open,
    category,
    onConfirm,
  }: {
    open: boolean;
    category: string;
    onConfirm: (items: Array<{ questionBankId: string; questionId: string; title: string }>) => Promise<void>;
  }) =>
    open ? (
      <div role="dialog" aria-label="bank import" data-category={category}>
        <button
          type="button"
          onClick={() =>
            void onConfirm([
              { questionBankId: "b1", questionId: "q1", title: "One" },
              { questionBankId: "b1", questionId: "q2", title: "Two" },
            ])
          }
        >
          mock import
        </button>
      </div>
    ) : null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: unknown, values?: Record<string, unknown>) =>
      typeof fallback === "string"
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""))
        : _key === "questionType.label.coding"
          ? "程式題"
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
    hasExamAttempts: false,
  }) as ContestDetail;

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  mocks.createContestProblem.mockResolvedValue({});
  mocks.refreshContest.mockResolvedValue(undefined);
  mocks.getContest.mockResolvedValue(makeContest(problems));
});

describe("CodingTestEditorLayout", () => {
  it("walks only matching contest problems and retains their original letters", async () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    const option = await screen.findByRole("option", { name: "Loops (2)" });
    const filter = option.closest("select")!;
    fireEvent.change(filter, { target: { value: "domain:Loops" } });
    fireEvent.click(await screen.findByRole("button", { name: "下一題 C" }));
    expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p3");
    fireEvent.change(filter, { target: { value: "unassigned" } });
    await waitFor(() => expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p2"));
    expect(screen.queryByRole("button", { name: /下一題/ })).toBeNull();
  });

  it("renders starter cards when there are no problems and creates one on click", async () => {
    render(
      <CodingTestEditorLayout
        contestId="c1"
        contest={makeContest([])}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /直接建立新題目/ }));
    await waitFor(() =>
      expect(mocks.createContestProblem).toHaveBeenCalledWith("c1", { title: "Hello World" }),
    );
  });

  it("mounts only the active problem editor and opens the add menu", () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    const editors = screen.getAllByTestId("embedded-editor");
    expect(editors).toHaveLength(1);
    expect(editors[0]).toHaveAttribute("data-problem", "p1");
    fireEvent.click(screen.getByRole("button", { name: "下一題 B" }));
    expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p2");

    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    expect(screen.getByRole("menuitem", { name: "程式題" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "從題庫匯入…" })).toBeVisible();
    expect(screen.queryByRole("complementary", { name: "題目來源" })).toBeNull();
  });

  it("adds a coding problem from the add menu", async () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "程式題" }));
    await waitFor(() => expect(mocks.createContestProblem).toHaveBeenCalledWith("c1", { title: "Hello World" }));
  });

  it("opens bank import from the add menu", () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "從題庫匯入…" }));
    expect(screen.getByRole("dialog", { name: "bank import" })).toHaveAttribute("data-category", "coding");
  });

  it("imports picked bank problems in one request and opens the last one", async () => {
    mocks.importContestProblemsFromBank.mockResolvedValue(undefined);
    const imported = [
      ...problems,
      { id: "p4", problemId: "prob4", label: "D", title: "One", order: 3, maxScore: 100 },
      { id: "p5", problemId: "prob5", label: "E", title: "Two", order: 4, maxScore: 100 },
    ];
    mocks.getContest.mockResolvedValue(makeContest(imported));
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "從題庫匯入…" }));
    fireEvent.click(screen.getByRole("button", { name: "mock import" }));
    await waitFor(() => expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p5"));
    expect(mocks.importContestProblemsFromBank).toHaveBeenCalledTimes(1);
    expect(mocks.importContestProblemsFromBank).toHaveBeenCalledWith("c1", [
      { question_bank_id: "b1", question_id: "q1" },
      { question_bank_id: "b1", question_id: "q2" },
    ]);
  });

  it("asks with the submission count before deleting", async () => {
    const submitted = [{ ...problems[0], submissionCount: 3 }, problems[1]];
    mocks.removeContestProblem.mockResolvedValue(undefined);
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(submitted)} />);
    fireEvent.click(screen.getByRole("button", { name: "mock delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "刪除這題" });
    expect(dialog).toHaveTextContent("已有 3 份提交，刪除後會一併移除。");
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() => expect(mocks.removeContestProblem).toHaveBeenCalledWith("c1", "p1"));
  });

  it("drops unsent edits and selects the next problem after a delete", async () => {
    mocks.removeContestProblem.mockResolvedValue(undefined);
    mocks.getContest.mockResolvedValue(makeContest([problems[0], problems[2]]));
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "下一題 B" }));
    fireEvent.click(screen.getByRole("button", { name: "mock delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "刪除這題" });
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() => expect(mocks.removeContestProblem).toHaveBeenCalledWith("c1", "p2"));
    expect(mocks.discardPending).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p3"));
  });

  it("selects the previous problem after deleting the last one", async () => {
    mocks.removeContestProblem.mockResolvedValue(undefined);
    mocks.getContest.mockResolvedValue(makeContest([problems[0], problems[1]]));
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "下一題 B" }));
    fireEvent.click(screen.getByRole("button", { name: "下一題 C" }));
    fireEvent.click(screen.getByRole("button", { name: "mock delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "刪除這題" });
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() => expect(mocks.removeContestProblem).toHaveBeenCalledWith("c1", "p3"));
    await waitFor(() => expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-problem", "p2"));
  });

  it("tells the teacher when a delete fails", async () => {
    mocks.removeContestProblem.mockRejectedValue(new Error("boom"));
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.click(screen.getByRole("button", { name: "mock delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "刪除這題" });
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", title: "刪除失敗" })),
    );
  });

  it("shows list saves in the editor header, not in the list", async () => {
    let finish: () => void = () => {};
    mocks.reorderContestProblems.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByTestId("embedded-editor")).toHaveAttribute("data-list-status", "saving"), { timeout: 2000 });
    expect(within(screen.getByRole("navigation", { name: "題目" })).queryByRole("status")).toBeNull();
    finish();
  });

  it("shows a coding icon on each row", () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);
    const row = document.querySelector<HTMLElement>('[data-row-key="p1"]')!;
    expect(row).toHaveTextContent("程式題");
    expect(row.querySelector("svg")).not.toBeNull();
  });

  it("lists the problems in the shared question list and saves a move", async () => {
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />);

    const list = screen.getByRole("navigation", { name: "題目" });
    expect(screen.getByText("滿分 300")).toBeVisible();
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
    render(<CodingTestEditorLayout contestId="c1" contest={makeContest(scored)} />);
    const row = (key: string) => document.querySelector<HTMLElement>(`[data-row-key="${key}"]`)!;
    expect(within(row("p2")).getByText("40")).toBeVisible();
    expect(within(row("p3")).getByText("100")).toBeVisible();
    expect(screen.getByText("滿分 240")).toBeVisible();
  });

  it("lets a teacher open the question sources while editing is guarded", () => {
    const onAttempt = vi.fn();
    render(
      <ExamEditGuard active onAttempt={onAttempt}>
        <CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />
      </ExamEditGuard>,
    );
    const add = screen.getByRole("button", { name: "新增題目" });
    fireEvent.pointerDown(add);
    fireEvent.click(add);
    expect(onAttempt).not.toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: "程式題" })).toBeVisible();
  });

  it("shows the problem list as the sidebar's second level in the exam workspace", () => {
    render(
      <AppShell sidebar={<a href="/prepare">準備</a>}>
        <CodingTestEditorLayout contestId="c1" contest={makeContest(problems)} />
      </AppShell>,
    );
    const list = screen.getByRole("complementary", { name: "題目" });
    expect(screen.getByRole("heading", { name: "題目編輯" })).toBeVisible();
    expect(screen.getByRole("main", { name: "題目編輯" })).not.toContainElement(list);
  });
});
