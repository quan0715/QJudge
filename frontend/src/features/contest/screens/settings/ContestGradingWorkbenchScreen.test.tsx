import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ExamPaper, ExamQuestion } from "@/core/entities/contest.entity";
import type { GradingAnswerRow } from "./grading/gradingTypes";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import ContestGradingWorkbenchScreen from "./ContestGradingWorkbenchScreen";

const mocks = vi.hoisted(() => ({
  gradeAnswer: vi.fn(),
  reloadAnswers: vi.fn(),
  showToast: vi.fn(),
  getExamPaper: vi.fn(),
  batch: {
    questions: [] as { questionId: string; status: string; ungradedCount: number; writtenCount: number; label: string; index: number }[],
    sessionId: null as string | null,
    units: [] as {unit_id: string; question_ids: string[]; run_id: string; total_count: number; draft_count: number; written_count: number; skipped_count: number; status: string}[],
    aiWrittenAnswerIds: new Set<string>(),
    overall: { ungradedTotal: 0 },
    canStart: true,
    busy: false,
    start: vi.fn(),
    startQuestion: vi.fn(),
    regradeQuestion: vi.fn(),
    revertQuestion: vi.fn(),
    loadQuestionFiles: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    error: undefined as string | undefined,
  },
  suggestions: {} as Record<string, { score: number | null; reason: string; synced: boolean }>,
  suggest: { start: vi.fn(), adopt: vi.fn(), skip: vi.fn() },
  published: false,
  appeals: [] as GradeAppeal[],
  updateAppeal: vi.fn(),
}));
vi.mock("@/features/contest/hooks/useGradeAppeals", () => ({
  useGradeAppeals: (_contestId: string, enabled: boolean) => ({
    appeals: enabled ? mocks.appeals : [], loading: false, error: "", refresh: vi.fn(), updateAppeal: mocks.updateAppeal,
  }),
}));
vi.mock("@/infrastructure/api/repositories/gradeAppeals.repository", () => ({
  getGradeAppeal: async (_contestId: string, id: number) => {
    const appeal = mocks.appeals.find(ticket => ticket.id === id);
    if (!appeal) throw new Error("Unknown fixture appeal");
    return {
      ...appeal,
      current_score: 5,
      current_max_score: 10,
      messages: [{ id: 1, content: `Review request ${id}`, author_id: appeal.student_id,
        author_username: appeal.student_username, created_at: appeal.created_at }],
    };
  },
}));

vi.mock("@/features/contest/contexts", () => ({
  useContest: () => ({ contest: { id: "exam", resultsPublished: mocks.published } }),
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1 } }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/infrastructure/api/repositories/examPaper.repository", () => ({
  getExamPaper: mocks.getExamPaper,
}));
vi.mock("@/shared/ui/markdown/MarkdownContent", () => ({
  default: { Problem: ({ children }: { children: ReactNode }) => <div>{children}</div> },
}));
vi.mock("@/features/contest/components/exam/AnswerDisplay", () => ({
  default: () => <div>Original answer</div>,
}));
vi.mock("@/features/chatbot/adapters/qJudgeCopilotMessageData", () => ({
  selectLatestTodoItems: () => [{ id: "t1", label: "Read the SOP", status: "in_progress" }],
}));
vi.mock("@copilot", () => ({
  useCopilotSessions: () => ({ activeSession: { status: "ready", data: { id: "sess", messages: [] } } }),
  useCopilotModels: () => ({
    models: [{ id: "m1", displayName: "Model" }],
    selectedModelId: "m1",
    status: "ready",
    error: null,
  }),
}));
vi.mock("./grading/batchGrading/useBatchGrading", () => ({
  useBatchGrading: () => mocks.batch,
}));
vi.mock("./grading/workbench/useQuestionSuggestions", () => ({
  useQuestionSuggestions: () => ({ suggestions: mocks.suggestions, running: false, ...mocks.suggest }),
}));
vi.mock("./grading/components/ScorePolicyMenu", () => ({
  default: ({ leadingItems, trailingItems }: { leadingItems?: { label: string }[]; trailingItems?: { label: string }[] }) => (
    <div data-testid="policy-menu">
      {leadingItems?.map((item) => <span key={item.label}>{item.label}</span>)}
      {trailingItems?.map((item) => <span key={item.label}>{item.label}</span>)}
    </div>
  ),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown, options?: Record<string, unknown>) => {
      const text = typeof fallback === "string" ? fallback : key;
      const values = (typeof fallback === "object" ? fallback : options) as Record<string, unknown> | undefined;
      return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name] ?? ""));
    },
  }),
}));

const q = (id: string, order: number, over: Partial<ExamQuestion>) =>
  ({ id, order, questionType: "short_answer", prompt: `Prompt ${id}`, options: [], explanation: "", ...over }) as ExamQuestion;
const groupQuestions = [
  q("a", 0, { groupId: "group", orderInGroup: 0, score: 3 }),
  q("b", 1, { groupId: "group", orderInGroup: 1, score: 5 }),
];
const single = q("c", 2, { score: 17, prompt: "Write a bill" });
const choice = q("d", 3, { score: 4, questionType: "single_choice", options: ["Pass", "Good", "Fail", "None"], correctAnswer: 2 });
const paper = {
  questions: [...groupQuestions, single, choice],
  groups: [],
  sections: [],
  blocks: [
    { kind: "group", id: "group", group: { title: "Shared task", sharedStemMarkdown: "Use one program." }, children: groupQuestions },
    { kind: "question", id: "c", question: single },
    { kind: "question", id: "d", question: choice },
  ],
} as unknown as ExamPaper;

const answer = (studentId: string, question: ExamQuestion, over: Partial<GradingAnswerRow> = {}) =>
  ({
    id: `${studentId}-${question.id}`,
    studentId,
    studentUsername: studentId,
    studentDisplayName: studentId,
    questionId: question.id,
    questionIndex: question.order + 1,
    questionType: question.questionType,
    maxScore: question.score,
    questionOptions: question.options,
    answerContent: { text: "Original answer" },
    score: null,
    feedback: "",
    isAutoGraded: false,
    correctAnswer: question.correctAnswer ?? null,
    ...over,
  }) as GradingAnswerRow;
const initialRows = [
  ...["s1", "s2"].flatMap((id) => groupQuestions.map((question) => answer(id, question))),
  answer("s1", single, { score: 10, feedback: "ok" }),
  answer("s2", single, { score: 15, feedback: "great", isAiGraded: true }),
  answer("s1", choice, { answerContent: { selected: 2 }, score: 4, isAutoGraded: true }),
  answer("s2", choice, { answerContent: { selected: 0 }, score: 0, isAutoGraded: true }),
];
let rows = initialRows;
vi.mock("./grading/useGradingData", () => ({
  useGradingData: () => ({
    loading: false,
    answers: rows,
    answersByQuestion: new Map(rows.map(({ questionId }) => [questionId, rows.filter((row) => row.questionId === questionId)])),
    students: ["s1", "s2"].map((id) => ({ studentId: id, username: id, displayName: id })),
    answersByStudent: new Map(["s1", "s2"].map((id) => [id, rows.filter((r) => r.studentId === id)])),
    questionProgress: [],
    gradeAnswer: mocks.gradeAnswer,
    reloadAnswers: mocks.reloadAnswers,
    refreshData: vi.fn(),
  }),
}));

async function setup(query = "grading_question=a&grading_student=s1") {
  const result = render(
    <QueryClientProvider client={new QueryClient({defaultOptions: {queries: {retry: false}}})}><MemoryRouter initialEntries={[`/?${query}`]}>
      <ContestGradingWorkbenchScreen />
    </MemoryRouter></QueryClientProvider>,
  );
  await screen.findByRole("tab", { name: /^學生作答/ });
  return result;
}
const rowButton = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const expandedRow = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`), expanded: true });
function edit(label: string, score: number, feedback: string, index: number) {
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: String(score) } });
  fireEvent.change(screen.getAllByRole("textbox", { name: "評語（選填）" })[index], { target: { value: feedback } });
}

beforeEach(() => {
  rows = initialRows;
  sessionStorage.clear();
  vi.clearAllMocks();
  mocks.published = false;
  mocks.appeals = [];
  mocks.suggestions = {};
  mocks.batch.aiWrittenAnswerIds = new Set(["s2-c"]);
  mocks.batch.sessionId = null;
  mocks.batch.questions = [];
  mocks.batch.error = undefined;
  mocks.batch.sessionId = null;
  mocks.batch.units = [];
  mocks.batch.start.mockResolvedValue(undefined);
  mocks.batch.regradeQuestion.mockResolvedValue(undefined);
  mocks.getExamPaper.mockResolvedValue(paper);
  mocks.gradeAnswer.mockResolvedValue(undefined);
  mocks.suggest.adopt.mockResolvedValue(undefined);
  mocks.suggest.skip.mockResolvedValue(undefined);
  mocks.batch.startQuestion.mockResolvedValue(undefined);
  HTMLElement.prototype.scrollTo = vi.fn();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("grading workbench", () => {
  it.each(["empty", "error"])("shows the %s grading state", async (state) => {
    if (state === "empty") mocks.getExamPaper.mockResolvedValue({ ...paper, questions: [], blocks: [] });
    else mocks.getExamPaper.mockRejectedValue(new Error("Paper unavailable"));
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ContestGradingWorkbenchScreen /></MemoryRouter></QueryClientProvider>);
    await screen.findByText(state === "empty" ? "尚無作答資料" : "Paper unavailable");
  });

  it("saves a sub-question and advances", async () => {
    await setup();
    edit("1(a)", 3, "Complete", 0);
    edit("1(b)", 1, "Partial", 1);
    fireEvent.click(screen.getByRole("button", { name: "儲存並下一位" }));
    await waitFor(() => expect(mocks.gradeAnswer).toHaveBeenCalledTimes(2));
    expect(mocks.gradeAnswer.mock.calls).toEqual([
      ["s1-a", 3, "Complete"],
      ["s1-b", 1, "Partial"],
    ]);
    await waitFor(() => expect(expandedRow("s2")).toBeInTheDocument());
  });

  it("waits for an active save and refreshes the lifecycle count after grading", async () => {
    const client = new QueryClient();
    const key = ["exam-dashboard-summary", "exam"];
    client.setQueryData(key, { graded: 1, pending: 1 });
    let finish!: () => void;
    mocks.gradeAnswer.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
    let flush: (() => Promise<void>) | null = null;
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/?grading_question=a&grading_student=s1"]}>
      <ContestGradingWorkbenchScreen registerBeforeLeave={(fn) => { flush = fn; }} />
    </MemoryRouter></QueryClientProvider>);
    await screen.findByRole("textbox", { name: "1(a)" });
    edit("1(a)", 2, "Review", 0);
    fireEvent.click(screen.getByRole("button", { name: "儲存並下一位" }));
    await waitFor(() => expect(mocks.gradeAnswer).toHaveBeenCalled());
    const left = vi.fn();
    const leaving = flush!().then(left);
    expect(left).not.toHaveBeenCalled();
    finish();
    await leaving;
    await waitFor(() => expect(client.getQueryState(key)?.isInvalidated).toBe(true));
  });

  it("preserves local feedback when refreshed grades arrive and updates untouched answers", async () => {
    const client = new QueryClient();
    const view = () => (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/?grading_question=a&grading_student=s1"]}>
          <ContestGradingWorkbenchScreen />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { rerender } = render(view());
    const feedbackFields = () => screen.getAllByRole("textbox", { name: "評語（選填）" });
    await screen.findAllByRole("textbox", { name: "評語（選填）" });
    fireEvent.change(feedbackFields()[0], { target: { value: "Local draft" } });
    rows = initialRows.map(row => row.studentId === "s1"
      ? { ...row, score: 2, feedback: "Updated by another teacher" }
      : row);
    rerender(view());
    expect(feedbackFields()[0]).toHaveValue("Local draft");
    expect(feedbackFields()[1]).toHaveValue("Updated by another teacher");
    expect(mocks.gradeAnswer).not.toHaveBeenCalled();
  });

  it("keeps the failed draft on partial failure", async () => {
    mocks.gradeAnswer.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("connection lost"));
    await setup();
    edit("1(a)", 3, "Complete", 0);
    edit("1(b)", 2, "Keep this draft", 1);
    fireEvent.click(screen.getByRole("button", { name: "儲存並下一位" }));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error" })));
    expect(expandedRow("s1")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "1(b)" })).toHaveValue("2");
  });

  it("Cmd/Ctrl+Enter saves and advances", async () => {
    await setup();
    edit("1(a)", 3, "Complete", 0);
    edit("1(b)", 1, "Partial", 1);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "1(b)" }), { key: "Enter", metaKey: true });
    await waitFor(() => expect(mocks.gradeAnswer).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(expandedRow("s2")).toBeInTheDocument());
  });

  it("reads an existing Beta draft", async () => {
    sessionStorage.setItem("grading-workbench:1:exam", JSON.stringify({ "s1-a": { score: 2, feedback: "d" } }));
    await setup();
    expect(screen.getByRole("textbox", { name: "1(a)" })).toHaveValue("2");
  });

  it("filters by source and sorts by score", async () => {
    await setup("grading_question=c");
    fireEvent.click(screen.getByRole("button", { name: "篩選" }));
    fireEvent.change(screen.getByRole("combobox", { name: "來源" }), { target: { value: "ai" } });
    expect(screen.queryByRole("button", { name: /^s1/ })).toBeNull();
    expect(rowButton("s2")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "來源" }), { target: { value: "all" } });
    fireEvent.change(screen.getByRole("combobox", { name: "排序" }), { target: { value: "desc" } });
    const names = screen.getAllByRole("button", { name: /^s\d/ }).map((button) => button.textContent?.slice(0, 2));
    expect(names).toEqual(["s2", "s1"]);
  });

  it("adopt all writes every pending suggestion", async () => {
    mocks.suggestions = { "s1-c": { score: 11, reason: "new", synced: false } };
    await setup("grading_question=c");
    expect(screen.getByText("AI 建議 1 份待審查")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "全部採用" }));
    await waitFor(() => expect(mocks.suggest.adopt).toHaveBeenCalled());
    await waitFor(() => expect(mocks.reloadAnswers).toHaveBeenCalledWith("fresh"));
    const [entries] = mocks.suggest.adopt.mock.calls[0];
    expect(entries.map((entry: { row: GradingAnswerRow; score: number; feedback: string }) => [entry.row.id, entry.score, entry.feedback])).toEqual([
      ["s1-c", 11, "new"],
    ]);
  });

  it("skip advances without writing", async () => {
    mocks.suggestions = { "s1-c": { score: 11, reason: "new", synced: false } };
    await setup("grading_question=c&grading_student=s1");
    fireEvent.click(screen.getByRole("button", { name: "略過建議" }));
    await waitFor(() => expect(mocks.suggest.skip).toHaveBeenCalledWith(["s1-c"]));
    expect(mocks.gradeAnswer).not.toHaveBeenCalled();
    await waitFor(() => expect(expandedRow("s2")).toBeInTheDocument());
  });

  it("objective unit shows automatic grading and hides the question AI action", async () => {
    await setup("grading_question=d");
    expect(rowButton("s1")).toHaveTextContent("自動");
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    expect(screen.queryByRole("button", { name: "AI 批改這題" })).toBeNull();
  });

  it("question modal routes to batch.startQuestion", async () => {
    await setup("grading_question=a");
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 批改這題" }));
    fireEvent.click(await screen.findByRole("button", { name: "開始" }));
    await waitFor(() => expect(mocks.batch.startQuestion).toHaveBeenCalledWith(["a", "b"], "m1"));
  });

  it("shows shared AI provenance and human-confirmed adoption without an owned batch", async () => {
    mocks.batch.aiWrittenAnswerIds = new Set();
    mocks.suggestions = { "s1-c": { score: 10, reason: "ok", synced: true } };
    await setup("grading_question=c");
    expect(within(rowButton("s1")).getByText("人工確認")).toBeInTheDocument();
    expect(within(rowButton("s2")).getByText("AI")).toBeInTheDocument();
  });

  it("regrade without anything AI-written explains instead of doing nothing", async () => {
    mocks.batch.aiWrittenAnswerIds = new Set();
    // Another grader's AI result is visible, but this session cannot revoke it.
    mocks.suggestions = { "s1-c": { score: 10, reason: "ok", synced: true } };
    await setup("grading_question=c");
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 批改這題" }));
    fireEvent.click(await screen.findByRole("button", { name: "開始" }));
    expect(await screen.findByText("這題沒有 AI 寫入的分數可以重改")).toBeInTheDocument();
    expect(mocks.batch.regradeQuestion).not.toHaveBeenCalled();
  });

  it("regrade reverts and requeues when the batch session has AI writes", async () => {
    mocks.batch.sessionId = "s1";
    await setup("grading_question=c");
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 批改這題" }));
    fireEvent.click(await screen.findByRole("button", { name: "開始" }));
    await waitFor(() => expect(mocks.batch.regradeQuestion).toHaveBeenCalledWith("c", undefined, "m1"));
  });

  it("whole-exam AI reuses an existing batch session", async () => {
    mocks.batch.sessionId = "s1";
    await setup("grading_question=c");
    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.grade.aiRemaining" }));
    fireEvent.click(await screen.findByRole("button", { name: "開始" }));
    await waitFor(() => expect(mocks.batch.startQuestion).toHaveBeenCalledWith(["a", "b"], "m1"));
    expect(mocks.batch.start).not.toHaveBeenCalled();
  });

  it("saving one graded child leaves the other ungraded child untouched", async () => {
    await setup();
    edit("1(a)", 3, "Complete", 0);
    fireEvent.click(screen.getByRole("button", { name: "儲存並下一位" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "success" })),
    );
    expect(mocks.gradeAnswer.mock.calls).toEqual([["s1-a", 3, "Complete"]]);
  });

  it("a question group shows its AI notice once", async () => {
    mocks.batch.questions = ["a", "b"].map((questionId, index) => ({
      questionId,
      status: "running",
      ungradedCount: 2,
      writtenCount: 0,
      label: `Q${index + 1}`,
      index,
    }));
    await setup("grading_question=a");
    expect(within(screen.getByRole("tabpanel")).getAllByText("grading.batch.noticeRunning")).toHaveLength(1);
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    expect(within(screen.getByRole("tabpanel")).getAllByText("grading.batch.noticeRunning")).toHaveLength(1);
  });

  it("ungraded rows of a running unit show that AI is grading them", async () => {
    mocks.batch.questions = ["a", "b"].map((questionId, index) => ({
      questionId,
      status: "running",
      ungradedCount: 2,
      writtenCount: 0,
      label: `Q${index + 1}`,
      index,
    }));
    await setup("grading_question=a");
    expect(screen.getByRole("button", { name: /^s1/ })).toHaveTextContent("AI 批改中");
    expect(screen.getByRole("button", { name: /^s2/ })).toHaveTextContent("AI 批改中");
  });

  it("rail counts only fully saved students while a group is running", async () => {
    mocks.batch.questions = ["a", "b"].map((questionId, index) => ({questionId, status: "running", ungradedCount: 2, writtenCount: 0, label: `Q${index+1}`, index}));
    const saved = rows.filter(row => row.studentId === "s1" && ["a", "b"].includes(row.questionId));
    saved.forEach(row => { row.score = 1; });
    try {
      await setup("grading_question=c");
      const rail = within(screen.getByRole("navigation", {name: "題目"}));
      expect(rail.getByRole("button", { name: /1\. Shared task/ })).toHaveTextContent("1/2");
    } finally {
      saved.forEach(row => { row.score = null; });
    }
  });

  it("a single question has one header menu holding the AI actions", async () => {
    mocks.batch.questions = [
      { questionId: "c", status: "completed", ungradedCount: 0, writtenCount: 2, label: "3.", index: 2, runId: "r1" } as never,
    ];
    await setup("grading_question=c");
    expect(screen.queryByRole("button", { name: "AI 操作" })).toBeNull();
    expect(within(screen.getByTestId("policy-menu")).getByText("AI 評分標準")).toBeInTheDocument();
  });

  it("shows batch grading errors instead of failing silently", async () => {
    mocks.batch.error = "連線逾時";
    await setup("grading_question=c");
    expect(within(screen.getByRole("tabpanel")).getByText("連線逾時")).toBeVisible();
  });

  it("starting AI on a question can open a new batch session", async () => {
    mocks.batch.sessionId = "sess";
    await setup("grading_question=a");
    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 批改這題" }));
    fireEvent.click(await screen.findByText("開新的 session"));
    fireEvent.click(screen.getByRole("button", { name: "開始" }));
    await waitFor(() =>
      expect(mocks.batch.startQuestion).toHaveBeenCalledWith(["a", "b"], "m1", { newSession: true }),
    );
  });

  it("rail progress counts fully graded students", async () => {
    await setup("grading_question=c");
    const rail = within(screen.getByRole("navigation", { name: "題目" }));
    expect(rail.getByRole("button", { name: /1\. Shared task/ })).toHaveTextContent("0/2");
    expect(rail.getByRole("button", { name: /1\. Shared task/ })).toBeInTheDocument();
    expect(rail.getByRole("button", { name: /2\. Write a bill/ })).toHaveAttribute("aria-current", "page");
  });
});

describe("grade appeals in the workbench", () => {
  const appeal = {
    id: 31, exam_answer: 5, question_id: "c", question_order: 2, question_label: "2", question_prompt: "Write a bill",
    student_id: "s2" as unknown as number, student_username: "s2", status: "open", waiting_for: "staff",
    created_at: "2026-11-01T00:00:00Z", closed_at: null, closed_by: null, last_message_at: "2026-11-02T00:00:00Z",
  } as GradeAppeal;

  it("does not submit a hidden student's draft through the grading shortcut", async () => {
    mocks.published = true;
    mocks.appeals = [{ ...appeal, question_id: "a" }];
    await setup();
    edit("1(a)", 3, "Keep my draft", 0);
    const filter = screen.getByRole("button", { name: /^有申訴/ });
    fireEvent.click(filter);
    expect(screen.queryByRole("button", { name: /^s1/ })).toBeNull();
    fireEvent.keyDown(filter, { key: "Enter", ctrlKey: true });
    await act(async () => {});
    expect(mocks.gradeAnswer).not.toHaveBeenCalled();
    fireEvent.click(filter);
    expect(screen.getByDisplayValue("Keep my draft")).toBeVisible();
  });

  it("opens the appealed answer through the question list and the appeals filter", async () => {
    mocks.published = true;
    mocks.appeals = [appeal];
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /2\. Write a bill/ }));
    fireEvent.click(screen.getByRole("button", { name: /^有申訴/ }));
    expect(screen.queryByRole("button", { name: /^s1/ })).toBeNull();
    fireEvent.click(rowButton("s2"));
    expect(await screen.findByText("Review request 31")).toBeVisible();
  });

  it("hides the appeals filter before results are published", async () => {
    await setup();
    expect(screen.queryByRole("button", { name: /^有申訴/ })).toBeNull();
  });

  it("marks a student row that has an appeal", async () => {
    mocks.published = true;
    mocks.appeals = [appeal];
    await setup("grading_question=c");
    const studentRow = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`), expanded: false });
    expect(studentRow("s2")).toHaveTextContent("待回覆申訴");
    expect(studentRow("s1")).not.toHaveTextContent("待回覆申訴");
  });

  it("renders the grading list and a single tabbed workspace", async () => {
    mocks.published = true;
    mocks.appeals = [appeal];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/?grading_question=a"]}>
          <ContestGradingWorkbenchScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const answersTab = await screen.findByRole("tab", { name: /^學生作答/ });
    expect(screen.queryByRole("complementary", { name: "題目與詳解" })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "題目" })).toBeNull();
    const gradeList = screen.getByRole("complementary", { name: "批改列表" });
    expect(gradeList).toHaveAttribute("data-level", "secondary");
    const listRows = within(within(gradeList).getByRole("navigation", { name: "題目" })).getAllByRole("button");
    expect(listRows).toHaveLength(3);
    expect(listRows[0]).toHaveTextContent("0/2");
    expect(screen.queryByRole("region", { name: "作答統計" })).toBeNull();
    expect(screen.queryByRole("button", { name: /完成批改|Finish/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /更多操作/ })).toBeNull();

    // One panel: the answers first, the question and key a tab away.
    expect(answersTab).toHaveAttribute("aria-selected", "true");
    // The tab is a name only; the list says how many are graded.
    expect(answersTab).toHaveAccessibleName("學生作答");
    expect(screen.getByRole("button", { name: /^未批改/ })).toBeEnabled();
    const answersRegion = screen.getByRole("region", { name: "作答" });
    expect(screen.getByText("Prompt a")).not.toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "題目與詳解" }));
    const questionPanel = screen.getByRole("tabpanel", { name: "題目與詳解" });
    expect(within(questionPanel).getByText("Prompt a")).toBeInTheDocument();
    expect(within(questionPanel).getByText("0 / 2")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "作答" })).toBeNull();
    expect(within(questionPanel).queryByRole("button", { name: /上一題|下一題/ })).toBeNull();

    // Picking another question keeps the tab.
    fireEvent.click(within(gradeList).getByRole("button", { name: /^2\./ }));
    expect(await within(screen.getByRole("tabpanel", { name: "題目與詳解" })).findByText("2 / 2")).toBeInTheDocument();
    expect(within(gradeList).getByRole("button", { name: /^2\./ })).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("tabpanel", { name: "題目與詳解" })).getByRole("progressbar")).toHaveAttribute("aria-label", "已批改 2 / 2，申訴 1");

    fireEvent.click(screen.getByRole("tab", { name: /^學生作答/ }));
    // The answers stay mounted behind the other tab, so an unsent appeal reply survives a look at the key.
    expect(screen.getByRole("region", { name: "作答" })).toBe(answersRegion);
    // Nothing left to grade here, so that filter rests.
    expect(screen.getByRole("button", { name: /^未批改/ })).toBeDisabled();
    expect(screen.queryByRole("tabpanel", { name: "題目與詳解" })).toBeNull();
  });
});
