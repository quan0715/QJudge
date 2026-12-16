import {
  act,
  fireEvent,
  render as renderUI,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paperFixture, questionFixture } from "./workbenchEdit.fixture";
import type { WorkbenchEditRailProps } from "./WorkbenchEditRail";
import type { ConfirmModalProps } from "@/shared/ui/modal";
import WorkbenchEditScreen from "./WorkbenchEditScreen";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { AppShell } from "@/shared/ui/kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainPlan: async () => ({ revision: 1, domains: [{ name: "Loops", questions: ["q1", "c1"] }] }),
}));

function render(ui: React.ReactElement) {
  const client = new QueryClient();
  return renderUI(ui, { wrapper: ({ children }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  ) });
}

const mocks = vi.hoisted(() => ({
  getExamPaper: vi.fn(),
  createExamPaperBlock: vi.fn(),
  updateExamPaperBlock: vi.fn(),
  deleteExamPaperBlock: vi.fn(),
  reorderExamPaperBlocks: vi.fn(),
  importExamQuestionsFromBank: vi.fn(),
  showToast: vi.fn(),
  contest: { id: "c1", status: "draft", hasExamAttempts: false },
  impactQuestions: [] as { questionId: string; totalAnswers: number; gradedCount: number }[],
  rail: null as WorkbenchEditRailProps | null,
  confirmOpen: false,
  confirmCount: 0,
}));
vi.mock("@/infrastructure/api/repositories", () => mocks);
vi.mock("@/features/contest/contexts", () => ({
  useContest: () => ({ contest: mocks.contest }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));
vi.mock("@/shared/ui/modal", async (original) => {
  const actual = await original<typeof import("@/shared/ui/modal")>();
  return {
    ...actual,
    ConfirmModal: (props: ConfirmModalProps) => {
      if (props.open && !mocks.confirmOpen) mocks.confirmCount++;
      mocks.confirmOpen = props.open;
      return <actual.ConfirmModal {...props} />;
    },
  };
});
vi.mock("@/features/question-banks/components/SaveToBankModal", () => ({
  SaveToBankModal: () => null,
}));
vi.mock(
  "@/features/contest/components/admin/examEditor/QuestionBankImportModal",
  () => ({ default: () => null }),
);
vi.mock("./WorkbenchEditRail", async (original) => {
  const actual = await original<typeof import("./WorkbenchEditRail")>();
  return {
    ...actual,
    WorkbenchEditRail: (props: WorkbenchEditRailProps) => {
      mocks.rail = props;
      return <actual.WorkbenchEditRail {...props} />;
    },
  };
});
vi.mock("@/features/contest/components/questionWorkbench/ClickToEditMarkdown", () => ({
  default: ({
    value,
    onChange,
    labelText,
  }: {
    value: string;
    onChange(v: string): void;
    labelText: string;
  }) => (
    <textarea
      aria-label={labelText}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));
vi.mock(
  "@/features/contest/components/admin/examEditor/hooks/useEditorImpactData",
  () => ({
    useEditorImpactData: () => ({
      status: "loaded",
      refresh: vi.fn(),
      getCounts: (id: string) => {
        const question = mocks.impactQuestions.find((item) => item.questionId === id);
        return { total: question?.totalAnswers ?? 0, graded: question?.gradedCount ?? 0 };
      },
    }),
  }),
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: unknown, values?: Record<string, unknown>) =>
      typeof fallback === "string"
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_, k) =>
            String(values?.[k] ?? ""),
          )
        : key,
  }),
}));
function CurrentLocation() {
  const { search } = useLocation();
  return <output data-testid="current-location">{search}</output>;
}

async function setup(query = "") {
  const view = render(
    <MemoryRouter initialEntries={["/?" + query]}>
      <ThemeProvider><WorkbenchEditScreen /></ThemeProvider>
      <CurrentLocation />
    </MemoryRouter>,
  );
  await waitFor(() => expect(mocks.rail).not.toBeNull());
  return view;
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 240,
    height: 40,
    top: 0,
    bottom: 40,
    left: 0,
    right: 240,
    toJSON: () => ({}),
  });
  vi.clearAllMocks();
  mocks.rail = null;
  mocks.confirmOpen = false;
  mocks.confirmCount = 0;
  mocks.contest.hasExamAttempts = false;
  mocks.impactQuestions = [];
  mocks.getExamPaper.mockResolvedValue(paperFixture());
  mocks.reorderExamPaperBlocks.mockResolvedValue(paperFixture());
  mocks.createExamPaperBlock.mockResolvedValue({
    kind: "question",
    id: "new",
    question: questionFixture("new"),
  });
  mocks.updateExamPaperBlock.mockResolvedValue(paperFixture().blocks[1]);
});
describe("edit container", () => {
  it("keeps the matching group and the original labels, then switches to unassigned questions", async () => {
    await setup("edit_item=q2");
    const labels = mocks.rail!.rows.map(row => row.label);
    const filter = () => screen.getByRole("combobox", { name: "domains.filter" });
    const displayed = () => Array.from(document.querySelectorAll("[data-row-key]"), el => el.getAttribute("data-row-key"));
    expect(await screen.findByRole("option", { name: "Loops (2)" })).toBeInTheDocument();
    fireEvent.change(filter(), { target: { value: "domain:Loops" } });
    await waitFor(() => expect(displayed()).toEqual(["q1", "g", "c1"]));
    expect(mocks.rail!.activeKey).toBe("q1");
    expect(mocks.rail!.rows.map(row => row.label)).toEqual(labels.slice(0, 3));
    expect(mocks.rail!.onMove).toBeUndefined();
    fireEvent.change(filter(), { target: { value: "unassigned" } });
    await waitFor(() => expect(displayed()).toEqual(["g", "c2", "q2"]));
    expect(mocks.rail!.activeKey).toBe("c2");
    fireEvent.change(filter(), { target: { value: "" } });
    await waitFor(() => expect(displayed()).toHaveLength(5));
    expect(mocks.rail!.onMove).toBeDefined();
  });

  it("focuses strictly on authoring without score policy or grading stats even when locked", async () => {
    mocks.contest.hasExamAttempts = true;
    await setup("edit_item=q1");
    expect(screen.queryByRole("button", { name: "分數政策" })).toBeNull();
    expect(screen.queryByRole("button", { name: "到批改模式看這題" })).toBeNull();
    expect(screen.queryByRole("button", { name: "批改這題" })).toBeNull();
    expect(screen.queryByRole("region", { name: "作答統計" })).toBeNull();
    expect(screen.queryByText(/已批改|平均分數|得分率/)).toBeNull();
  });
  it("lists a group's questions under it and highlights the open one", async () => {
    await setup("edit_item=c1");
    expect(mocks.rail?.rows.map((row) => row.key)).toEqual(
      expect.arrayContaining(["g", "c1", "c2"]),
    );
    expect(mocks.rail?.activeKey).toBe("c1");
    expect(
      document.querySelector('[data-row-key="c1"]')?.closest("[role=group]"),
    ).not.toBeNull();
  });
  it("navigates in paper order when block questions are separate API objects", async () => {
    const paper = paperFixture();
    paper.questions = paper.questions.map((question) => ({ ...question }));
    mocks.getExamPaper.mockResolvedValue(paper);
    await setup("edit_item=q2");
    const navigation = screen.getByRole("navigation", { name: "切換題目" });
    expect(within(navigation).getByRole("button", { name: "下一題", exact: true })).toBeDisabled();
    fireEvent.click(within(navigation).getByRole("button", { name: "上一題 2(b)." }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c2"));
    expect(mocks.rail?.activeKey).toBe("c2");
  });
  it("moves forward from the first question into the first group child", async () => {
    const paper = paperFixture();
    paper.questions = paper.questions.map((question) => ({ ...question }));
    mocks.getExamPaper.mockResolvedValue(paper);
    await setup();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "下一題 2(a)." })); });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c1"));
  });
  it("opens a child question as a full page", async () => {
    await setup("edit_item=c1");
    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1 })).toHaveTextContent("2(a).");
    expect(within(main).getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c1");
    expect(within(main).queryByRole("textbox", { name: "共同題幹" })).toBeNull();
    expect(mocks.rail?.activeKey).toBe("c1");
    fireEvent.click(within(main).getByRole("button", { name: "回到 2." }));
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("g"));
    expect(await screen.findByRole("textbox", { name: "共同題幹" })).toHaveValue("Shared stem");
  });
  it("walks prev and next through group children", async () => {
    await setup("edit_item=c1");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "下一題 2(b)." })); });
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("c2"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^下一題 3/ })); });
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("q2"));
  });
  it("waits for the open child to save before jumping to another child", async () => {
    let finishSave: () => void = () => {};
    mocks.updateExamPaperBlock.mockImplementationOnce(
      () => new Promise<void>((resolve) => { finishSave = resolve; }),
    );
    await setup("edit_item=c1");
    fireEvent.change(screen.getByRole("textbox", { name: "題目敘述" }), {
      target: { value: "Saved before switching" },
    });
    const saved = paperFixture();
    saved.questions[1].prompt = "Saved before switching";
    mocks.getExamPaper.mockResolvedValue(saved);
    fireEvent.click(screen.getByRole("button", { name: "下一題 2(b)." }));
    await waitFor(() =>
      expect(mocks.updateExamPaperBlock).toHaveBeenCalledWith(
        "c1", "c1",
        expect.objectContaining({
          question: expect.objectContaining({ prompt: "Saved before switching" }),
        }),
      ),
    );
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue(
      "Saved before switching",
    );
    await act(async () => finishSave());
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c2"),
    );
    expect(mocks.rail?.activeKey).toBe("c2");
  });
  it("walks from a group page to the question before it and to its first child", async () => {
    await setup("edit_item=g");
    expect(await screen.findByRole("textbox", { name: "共同題幹" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^上一題 1/ })).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "下一題 2(a)." })); });
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("c1"));
  });
  it("keeps a tab picked while the previous question is still saving", async () => {
    let finishSave: () => void = () => {};
    mocks.updateExamPaperBlock.mockImplementationOnce(
      () => new Promise<void>((resolve) => { finishSave = resolve; }),
    );
    await setup("edit_item=c1");
    fireEvent.change(screen.getByRole("textbox", { name: "題目敘述" }), {
      target: { value: "Saved before switching" },
    });
    fireEvent.click(screen.getByRole("button", { name: "下一題 2(b)." }));
    await waitFor(() => expect(mocks.updateExamPaperBlock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: "評分" }));
    await act(async () => finishSave());
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("c2"));
    expect(screen.getByTestId("current-location").textContent).toContain("edit_tab=grading");
  });
  it("opens a child publish issue inside its group and highlights the answer field", async () => {
    const paper = paperFixture();
    paper.questions[2].correctAnswer = null;
    mocks.getExamPaper.mockResolvedValue(paper);
    await setup();
    expect(mocks.rail?.rows.find((row) => row.key === "g")?.hasIssue).toBe(true);
    fireEvent.click(
      within(screen.getByRole("region", { name: "發布前檢查" })).getByRole(
        "button", { name: "查看" },
      ),
    );
    fireEvent.click(
      within(await screen.findByRole("complementary", { name: "發布前檢查" })).getByRole(
        "button", { name: /2\(b\)..*Prompt c2/ },
      ),
    );
    await screen.findByRole("navigation", { name: "發布前檢查導覽" });
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c2"),
    );
    expect(screen.queryByRole("textbox", { name: "共同題幹" })).toBeNull();
    expect(
      within(screen.getByRole("region", { name: "選項與正確答案" })).getByText(
        "改好後這一項會自動消失",
      ),
    ).toBeInTheDocument();
  });
  it("jumps to the content tab for a publish issue", async () => {
    const paper = paperFixture();
    paper.questions[0].correctAnswer = null;
    mocks.getExamPaper.mockResolvedValue(paper);
    await setup("edit_item=q2&edit_tab=grading");
    fireEvent.click(
      within(screen.getByRole("region", { name: "發布前檢查" })).getByRole("button", { name: "查看" }),
    );
    fireEvent.click(
      within(await screen.findByRole("complementary", { name: "發布前檢查" })).getByRole("button", {
        name: /1..*Prompt q1/,
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "題目" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(screen.getByTestId("current-location").textContent).toContain("edit_item=q1");
    expect(screen.getByRole("region", { name: "選項與正確答案" })).toBeInTheDocument();
  });
  it("reorders children from the question list", async () => {
    await setup("edit_item=c1");
    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[2], { key: "ArrowDown" });
    await waitFor(() =>
      expect(mocks.reorderExamPaperBlocks).toHaveBeenCalledWith("c1", [
        { kind: "question", id: "q1" },
        { kind: "group", id: "g", children: ["c2", "c1"] },
        { kind: "question", id: "q2" },
      ]),
    );
  });
  it("keeps the group selected after deleting its open child", async () => {
    await setup("edit_item=c1");
    const next = paperFixture();
    next.questions = next.questions.filter((question) => question.id !== "c1");
    if (next.blocks[1].kind === "group")
      next.blocks[1].children = next.blocks[1].children.filter(
        (question) => question.id !== "c1",
      );
    mocks.getExamPaper.mockResolvedValue(next);
    fireEvent.click(
      within(screen.getByRole("main")).getByRole("button", { name: /刪除這題$/ }),
    );
    const dialog = await screen.findByRole("dialog", { name: "刪除這題" });
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() =>
      expect(mocks.deleteExamPaperBlock).toHaveBeenCalledWith("c1", "c1"),
    );
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("g"));
    expect(
      await screen.findByRole("textbox", { name: "共同題幹" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "題目敘述" })).toBeNull(),
    );
  });
  it("empty paper shows empty state", async () => {
    mocks.getExamPaper.mockResolvedValue({
      questions: [],
      groups: [],
      sections: [],
      blocks: [],
    });
    await setup();
    expect(screen.getByText("考卷尚無題目")).toBeTruthy();
    expect(screen.getByRole("button", { name: "新增題目" })).toBeTruthy();
  });
  it("move sends full reorder payload", async () => {
    await setup();
    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    await waitFor(() =>
      expect(mocks.reorderExamPaperBlocks).toHaveBeenCalledWith("c1", [
        { kind: "group", id: "g", children: ["c1", "c2"] },
        { kind: "question", id: "q1" },
        { kind: "question", id: "q2" },
      ]),
    );
  });
  it("reverts order and toasts when reorder fails", async () => {
    mocks.reorderExamPaperBlocks.mockRejectedValueOnce(new Error("offline"));
    await setup();
    fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "error" }),
      ),
    );
    expect(
      Array.from(document.querySelectorAll("[data-row-key]")).map((n) =>
        n.getAttribute("data-row-key"),
      ),
    ).toEqual(["q1", "g", "c1", "c2", "q2"]);
  });
  it("adds a question after the selected block", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "單選題" }));
    await waitFor(() =>
      expect(mocks.createExamPaperBlock).toHaveBeenCalledWith("c1", {
        kind: "question",
        question: {
          question_type: "single_choice",
          prompt: "New question",
          score: 5,
          options: ["Option A", "Option B"],
          order: 1,
        },
      }),
    );
  });
  it("adds to the group when a group is selected", async () => {
    await setup("edit_item=g");
    fireEvent.click(screen.getByRole("button", { name: "新增題目" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "單選題" }));
    await waitFor(() =>
      expect(mocks.updateExamPaperBlock).toHaveBeenCalledWith("c1", "g", {
        kind: "group",
        children: [
          {
            question_type: "single_choice",
            prompt: "New question",
            score: 5,
            options: ["Option A", "Option B"],
          },
        ],
      }),
    );
  });
  it("keeps an invalid draft selected when another question is picked", async () => {
    await setup();
    fireEvent.change(screen.getByRole("textbox", { name: "題目敘述" }), {
      target: { value: "Keep my unsaved prompt" },
    });
    fireEvent.click(screen.getByRole("button", { name: "新增選項" }));
    await act(async () => {
      await mocks.rail!.onSelect("q2");
    });
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue(
      "Keep my unsaved prompt",
    );
    expect(screen.getByRole("textbox", { name: "選項 C" })).toHaveValue("");
    expect(mocks.updateExamPaperBlock).not.toHaveBeenCalled();
  });
  it("delete asks for confirmation", async () => {
    await setup();
    await act(async () => {
      void mocks.rail!.onSelect("q1");
    });
    fireEvent.click(screen.getByRole("button", { name: /刪除這題$/ }));
    expect(mocks.deleteExamPaperBlock).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "刪除這題" });
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() =>
      expect(mocks.deleteExamPaperBlock).toHaveBeenCalledWith("c1", "q1"),
    );
  });
  it("answered paper still allows adding, moving and deleting", async () => {
    mocks.contest.hasExamAttempts = true;
    mocks.deleteExamPaperBlock.mockResolvedValue(undefined);
    await setup();
    expect(screen.getAllByRole("button", { name: /拖曳排序/ }).length).toBeGreaterThan(0);
    await act(async () => {
      await mocks.rail!.onMove!("q1", {
        zone: "top",
        refBlockId: "g",
        position: "after",
      });
    });
    await waitFor(() => expect(mocks.reorderExamPaperBlocks).toHaveBeenCalled());
    await act(async () => {
      mocks.rail!.onAdd({ kind: "question", type: "essay" });
    });
    await waitFor(() => expect(mocks.createExamPaperBlock).toHaveBeenCalled());
  });
  it("names the answers that deleting an answered question removes", async () => {
    mocks.contest.hasExamAttempts = true;
    mocks.impactQuestions = [{ questionId: "q1", totalAnswers: 3, gradedCount: 1 }];
    mocks.deleteExamPaperBlock.mockResolvedValue(undefined);
    await setup("edit_item=q1");
    fireEvent.click(
      within(screen.getByRole("main")).getByRole("button", { name: /刪除這題$/ }),
    );
    const dialog = await screen.findByRole("dialog", { name: "刪除這題" });
    expect(dialog).toHaveTextContent("3 份作答");
    fireEvent.click(within(dialog).getByRole("button", { name: /刪除$/ }));
    await waitFor(() =>
      expect(mocks.deleteExamPaperBlock).toHaveBeenCalledWith("c1", "q1"),
    );
  });
});

it("stays on a fixed issue until the teacher moves on, then closes when all are fixed", async () => {
  const first = paperFixture();
  first.questions[0].correctAnswer = null;
  first.questions[3].prompt = "New question";
  mocks.getExamPaper.mockResolvedValue(first);
  await setup();
  fireEvent.click(
    within(screen.getByRole("region", { name: "發布前檢查" })).getByRole(
      "button",
      { name: "查看" },
    ),
  );
  fireEvent.click(
    within(
      await screen.findByRole("complementary", { name: "發布前檢查" }),
    ).getByRole("button", { name: /1..*Prompt q1/ }),
  );
  const bar = await screen.findByRole("navigation", { name: "發布前檢查導覽" });
  expect(bar).toHaveTextContent("1/2");
  const second = paperFixture();
  second.questions[0].correctAnswer = 1;
  second.questions[3].prompt = "New question";
  mocks.getExamPaper.mockResolvedValue(second);
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("radio", { name: "B" }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(
    screen.getByRole("navigation", { name: "發布前檢查導覽" }),
  ).toHaveTextContent("已修好，還有 1 項");
  expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt q1");
  expect(screen.queryByText("改好後這一項會自動消失")).toBeNull();
  expect(screen.getByRole("button", { name: "上一項" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "下一項" }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("New question");
  expect(
    screen.getByRole("navigation", { name: "發布前檢查導覽" }),
  ).toHaveTextContent("1/1");
  const final = paperFixture();
  final.questions[0].correctAnswer = 1;
  final.questions[3].prompt = "Fixed prompt";
  mocks.getExamPaper.mockResolvedValue(final);
  fireEvent.change(screen.getByRole("textbox", { name: "題目敘述" }), {
    target: { value: "Fixed prompt" },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(
    screen.queryByRole("navigation", { name: "發布前檢查導覽" }),
  ).toBeNull();
});

it("keeps the initial question selected after reordering the first block", async () => {
  const moved = paperFixture();
  moved.blocks = [moved.blocks[1], moved.blocks[0], moved.blocks[2]];
  mocks.reorderExamPaperBlocks.mockResolvedValue(moved);
  await setup();
  // Initial selection is persisted through a router transition before reordering.
  await waitFor(() =>
    expect(screen.getByTestId("current-location")).toHaveTextContent("edit_item=q1"),
  );
  fireEvent.keyDown(screen.getAllByRole("button", { name: /拖曳排序/ })[0], { key: "ArrowDown" });
  await waitFor(() => expect(mocks.reorderExamPaperBlocks).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt q1"),
  );
});

it("ends publish review when another item is selected from the rail", async () => {
  const paper = paperFixture();
  paper.questions[0].correctAnswer = null;
  mocks.getExamPaper.mockResolvedValue(paper);
  await setup();
  fireEvent.click(
    within(screen.getByRole("region", { name: "發布前檢查" })).getByRole(
      "button",
      { name: "查看" },
    ),
  );
  fireEvent.click(
    within(
      await screen.findByRole("complementary", { name: "發布前檢查" }),
    ).getByRole("button", { name: /1..*Prompt q1/ }),
  );
  await screen.findByRole("navigation", { name: "發布前檢查導覽" });
  fireEvent.click(screen.getByRole("button", { name: /^2..*Shared task/ }));
  await waitFor(() =>
    expect(
      screen.queryByRole("navigation", { name: "發布前檢查導覽" }),
    ).toBeNull(),
  );
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "題組標題" })).toHaveValue("Shared task"),
  );
});

it("shows the paper's full score in the rail header rather than the question count", async () => {
  const paper = paperFixture();
  mocks.getExamPaper.mockResolvedValue(paper);
  await setup();
  expect(screen.getByText("滿分 20", { exact: true })).toBeTruthy();
  expect(screen.queryByText("4 題", { exact: true })).toBeNull();
});

it("keeps the question list mounted while loading and after a load error", async () => {
  let reject: (err: Error) => void = () => {};
  mocks.getExamPaper.mockReturnValue(
    new Promise((_, fail) => {
      reject = fail;
    }),
  );
  render(
    <MemoryRouter initialEntries={["/?panel=grading-workbench"]}>
      <ThemeProvider><WorkbenchEditScreen /></ThemeProvider>
      <CurrentLocation />
    </MemoryRouter>,
  );
  expect(screen.getByText("題目編輯")).toBeTruthy();
  await act(async () => reject(new Error("offline")));
  expect(await screen.findByRole("button", { name: "重新載入" })).toBeTruthy();
  expect(screen.getByText("題目編輯")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "改用舊版考卷管理" })).toBeNull();
});

async function findDiscardDialog() {
  const title = await screen.findByText("要捨棄未儲存的變更嗎？");
  const dialog = title.closest('[role="dialog"]') as HTMLElement;
  await waitFor(() =>
    expect(
      within(dialog).getByRole("button", { name: "留在這題" }),
    ).toBeTruthy(),
  );
  return dialog;
}
describe("locked unsaved edits", () => {
  beforeEach(() => {
    mocks.contest.hasExamAttempts = true;
  });
  it("confirms discarding a child only once before opening another child", async () => {
    await setup("edit_item=c1");
    fireEvent.click(screen.getByRole("radio", { name: "B" }));
    fireEvent.click(screen.getByRole("button", { name: "下一題 2(b)." }));
    const dialog = await findDiscardDialog();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /捨棄變更$/ }));
    });
    await waitFor(() => expect(mocks.rail?.activeKey).toBe("c2"));
    expect(mocks.confirmOpen).toBe(false);
    expect(mocks.confirmCount).toBe(1);
    expect(mocks.updateExamPaperBlock).not.toHaveBeenCalled();
  });
  it("asks before leaving a question with unsaved changes", async () => {
    await setup();
    fireEvent.click(screen.getByRole("radio", { name: "B" }));
    await act(async () => {
      void mocks.rail!.onSelect("q2");
    });
    let dialog = await findDiscardDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "留在這題" }));
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt q1");
    expect(screen.getByRole("radio", { name: "B" })).toBeChecked();
    await act(async () => {
      void mocks.rail!.onSelect("q2");
    });
    dialog = await findDiscardDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: /捨棄變更$/ }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt q2"),
    );
    expect(mocks.updateExamPaperBlock).not.toHaveBeenCalled();
  });
  it("leaves a clean question without asking", async () => {
    await setup();
    await act(async () => {
      await mocks.rail!.onSelect("q2");
    });
    expect(screen.queryByText("要捨棄未儲存的變更嗎？")).toBeNull();
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt q2");
  });
  it("asks before leaving a group whose open child has unsaved changes", async () => {
    await setup("edit_item=g");
    const main = screen.getByRole("main");
    fireEvent.click(within(main).getByRole("button", { name: /^2\(a\)\./ }));
    fireEvent.click(await within(main).findByRole("radio", { name: "B" }));
    await act(async () => {
      void mocks.rail!.onSelect("q2");
    });
    const dialog = await findDiscardDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "留在這題" }));
    expect(screen.getByRole("textbox", { name: "題目敘述" })).toHaveValue("Prompt c1");
  });
});

it("shows the question list as the sidebar's second level in the exam workspace", async () => {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <ThemeProvider>
        <AppShell sidebar={<a href="/prepare">準備</a>}>
          <WorkbenchEditScreen />
        </AppShell>
      </ThemeProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(mocks.rail).not.toBeNull());
  const list = await screen.findByRole("complementary", { name: "題目" });
  expect(within(list).getByRole("heading", { name: "題目編輯" })).toBeVisible();
  expect(screen.getByRole("main", { name: "題目編輯" })).not.toContainElement(list);
  expect(screen.getByRole("button", { name: "展開側欄" })).toBeVisible();
});
