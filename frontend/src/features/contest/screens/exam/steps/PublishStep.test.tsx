import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type {
  ContestDetail,
  ContestProblemSummary,
  ExamQuestion,
} from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import PublishStep from "./PublishStep";

const { update, remove, warning, refresh, getPaper, requestStep } = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  warning: vi.fn(),
  refresh: vi.fn(),
  getPaper: vi.fn(),
  requestStep: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  updateContest: update,
  deleteContest: remove,
  getExamPaper: getPaper,
}));
vi.mock("@/features/contest/hooks/useExamPublishWarning", () => ({
  useExamPublishWarning: () => warning,
}));
vi.mock("@/features/contest/contexts", () => ({
  useContest: () => ({ refreshContest: refresh }),
  useContestAdmin: () => ({ participants: [] }),
}));

const Where = () => {
  const { pathname, search } = useLocation();
  return (
    <div data-testid="where">
      {pathname}
      {search}
    </div>
  );
};

const Search = () => <div data-testid="search">{useLocation().search}</div>;

const paperQuestions: ExamQuestion[] = [
  {
    id: "q1",
    questionType: "single_choice",
    prompt: "Q1",
    options: ["A", "B"],
    correctAnswer: 0,
    score: 40,
    order: 0,
  },
  {
    id: "q2",
    questionType: "essay",
    prompt: "Q2",
    options: [],
    correctAnswer: null,
    score: 60,
    order: 1,
  },
];

const exam = {
  id: "e",
  name: "期中考",
  description: "",
  rules: "",
  status: "draft",
  contestType: "paper_exam",
  examQuestionsCount: 2,
  boundClassroomId: "c1",
  permissions: { canToggleStatus: true, canDeleteContest: true },
  startTime: "2026-05-01T01:00:00.000Z",
  endTime: "2026-05-02T01:00:00.000Z",
  attendanceCheckEnabled: false,
  attendancePhotoPolicy: "room",
  cheatDetectionEnabled: false,
  webcamRequired: false,
  allowMultipleJoins: false,
  scoreboardVisibleDuringContest: false,
  expandQuestionNumbers: false,
} as ContestDetail;

function PublishHarness({
  contest,
}: {
  contest: ContestDetail;
}) {
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setActionHost} />
      <Search />
      <ExamWorkspaceSlots.Provider
        value={{ actionHost, registerBeforeLeave: () => () => {}, requestStep }}
      >
        <Routes>
          <Route
            path="/classrooms/:classroomId/contest/:contestId/admin/publish"
            element={<PublishStep contest={contest} contestId={contest.id} />}
          />
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/compose" element={<Where />} />
          <Route path="/classrooms/:id" element={<Where />} />
        </Routes>
      </ExamWorkspaceSlots.Provider>
    </>
  );
}

const renderPublish = (contest: ContestDetail = exam, search = "") =>
  render(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish" + search]}>
      <PublishHarness contest={contest} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  warning.mockResolvedValue(undefined);
  update.mockResolvedValue({});
  remove.mockResolvedValue(undefined);
  getPaper.mockResolvedValue({
    questions: paperQuestions,
    groups: [],
    sections: [],
    blocks: [],
  });
});

const future = { startTime: "2030-05-01T01:00:00.000Z", endTime: "2030-05-01T04:00:00.000Z" };
const stepNames = () => screen.getAllByRole("region").map((region) => within(region).getByRole("heading").textContent);
const step = (name: string) => screen.getByRole("region", { name: new RegExp(name) });
const figure = (value: string) => (_: string, element: Element | null) => element?.tagName === "P" && element.textContent === value + "題";
const stage = (value: string | RegExp) => screen.getByText((_, element) =>
  element?.tagName === "P" && element.getAttribute("data-stage") !== null
  && (typeof value === "string" ? element.textContent === value : value.test(element.textContent ?? "")));
const paperWith = (questions: ExamQuestion[]) => ({ questions, groups: [], sections: [], blocks: [] });

it("walks the three steps in order and says what the draft still lacks", async () => {
  getPaper.mockResolvedValue(paperWith([{ ...paperQuestions[0], correctAnswer: null }, paperQuestions[1]]));
  renderPublish({ ...exam, ...future });
  await waitFor(() => expect(step("試卷")).toHaveAttribute("aria-current", "step"));
  expect(stepNames()).toEqual(["試卷", "時段", "考場規則"]);
  expect(stage("草稿1 題待修正")).toBeVisible();
  expect(step("時段")).not.toHaveAttribute("aria-current");
});

it("leads the paper step with the count and one tile per question", async () => {
  renderPublish({ ...exam, ...future });
  const paper = step("試卷");
  await waitFor(() => expect(within(paper).getAllByRole("button", { name: /分/ })).toHaveLength(2));
  expect(within(paper).getByText(figure("2"))).toBeVisible();
  expect(within(paper).getByText(/滿分 100/)).toBeVisible();
});

it("offers one fix at a time in paper order", async () => {
  getPaper.mockResolvedValue(paperWith([
    paperQuestions[0],
    { ...paperQuestions[1], id: "q2", questionType: "single_choice", options: ["A", "B"], correctAnswer: null, prompt: "New question" },
  ]));
  renderPublish({ ...exam, ...future });
  const paper = step("試卷");
  expect(await within(paper).findByText(/第 2 題.*缺參考答案.*預設題幹待修改/)).toBeVisible();
  expect(within(paper).queryByText(/還有/)).toBeNull();
  fireEvent.click(within(paper).getByRole("button", { name: /修正這題/ }));
  expect(screen.getByTestId("where")).toHaveTextContent("compose?edit_item=q2");
});

it("opens a flagged question from its tile", async () => {
  getPaper.mockResolvedValue(paperWith([paperQuestions[0], { ...paperQuestions[1], questionType: "single_choice", options: ["A", "B"], correctAnswer: null }]));
  renderPublish({ ...exam, ...future });
  fireEvent.click(await within(step("試卷")).findByRole("button", { name: /缺參考答案/ }));
  expect(screen.getByTestId("where")).toHaveTextContent("compose?edit_item=q2");
});

it("starts a new draft at the paper with an unset window", async () => {
  getPaper.mockResolvedValue(paperWith([]));
  renderPublish({ ...exam, examQuestionsCount: 0, startTime: "", endTime: "" });
  const paper = step("試卷");
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  expect(within(paper).getByText(figure("0"))).toBeVisible();
  fireEvent.click(within(paper).getByRole("button", { name: "開始出題" }));
  expect(requestStep).toHaveBeenCalledWith("compose");
  expect(within(step("時段")).getAllByText("未設定")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "發布考試" })).toBeDisabled();
  expect(stage("草稿還沒有題目")).toBeVisible();
});

it("publishes a scheduled draft from the header after checking its paper", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(screen.getByRole("button", { name: "發布考試" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
  expect(warning).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps publication blocked while a paper warning awaits confirmation", async () => {
  warning.mockResolvedValue("Missing answer");
  renderPublish({ ...exam, ...future });
  fireEvent.click(screen.getByRole("button", { name: "發布考試" }));
  expect(await screen.findByText("Missing answer")).toBeVisible();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "button.cancel" }));
  expect(update).not.toHaveBeenCalled();
});

it("keeps fixing after an early publish", async () => {
  getPaper.mockResolvedValue(paperWith([{ ...paperQuestions[0], correctAnswer: null }, paperQuestions[1]]));
  renderPublish({ ...exam, ...future, status: "published" });
  await waitFor(() => expect(step("試卷")).toHaveAttribute("aria-current", "step"));
  expect(stage(/^已發布距開考 \d+ 天/)).toBeVisible();
  expect(screen.queryAllByRole("img", { name: "完成" })).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "發布考試" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "取消發布" }));
  expect(await screen.findByRole("dialog")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});

it("says a published exam is running and how long it has left", () => {
  const start = new Date(Date.now() - 30 * 60_000).toISOString();
  const end = new Date(Date.now() + 90 * 60_000 + 30_000).toISOString();
  renderPublish({ ...exam, status: "published", startTime: start, endTime: end });
  expect(stage("考試進行中還剩 1 時 30 分")).toBeVisible();
});

it("says a scheduled draft can be published", async () => {
  renderPublish({ ...exam, ...future });
  expect(await screen.findByText((_, element) => element?.getAttribute("data-stage") !== null && element?.textContent === "草稿可以發布")).toBeVisible();
});

it("drops unpublish once the exam has started", () => {
  const started = { ...exam, status: "published" as const };
  const view = renderPublish(started);
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  expect(screen.queryByRole("menuitem", { name: "取消發布" })).toBeNull();
  expect(screen.getByRole("menuitem", { name: "刪除考試" })).toBeVisible();
  view.unmount();
  renderPublish({ ...started, permissions: { canToggleStatus: true, canDeleteContest: false } } as ContestDetail);
  expect(screen.queryByRole("button", { name: "更多動作" })).toBeNull();
});

it("deletes the exam from the more menu after confirmation", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "刪除考試" }));
  const confirmDialog = await screen.findByRole("dialog");
  expect(confirmDialog).toHaveTextContent("settings.confirmDelete");
  fireEvent.click(within(confirmDialog).getByRole("button", { name: "button.delete" }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("e"));
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/c1"));
});

it("opens the editor from a coding exam's tile", () => {
  const codingProblems: ContestProblemSummary[] = [
    { id: "p1", problemId: "cp1", label: "A", title: "Sum", maxScore: 100, difficulty: "easy" },
    { id: "p2", problemId: "cp2", label: "B", title: "Tree", maxScore: 200, difficulty: "hard" },
  ];
  renderPublish({ ...exam, ...future, contestType: "coding", examQuestionsCount: 0, problems: codingProblems });
  const paper = step("題目");
  expect(within(paper).getByText(/滿分 300/)).toBeVisible();
  expect(within(paper).getByRole("button", { name: /^B.*Hard/ })).toBeVisible();
  expect(within(paper).queryByText(/Easy 100 分/)).toBeNull();
  fireEvent.click(within(paper).getByRole("button", { name: /^A.*Easy/ }));
  expect(requestStep).toHaveBeenCalledWith("compose");
});

it("does not call the paper done until it has loaded", async () => {
  getPaper.mockRejectedValue(new Error("offline"));
  renderPublish({ ...exam, ...future });
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  expect(step("試卷")).toHaveAttribute("aria-current", "step");
  expect(within(step("試卷")).queryByRole("img", { name: "完成" })).toBeNull();
});

it("refuses to unpublish once the start passes while the page is open", async () => {
  const start = Date.now() + 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(start).toISOString(), endTime: new Date(start + 3_600_000).toISOString() });
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  const later = vi.spyOn(Date, "now").mockReturnValue(start + 120_000);
  fireEvent.click(screen.getByRole("menuitem", { name: "取消發布" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("考試已開始，不能取消發布");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(update).not.toHaveBeenCalled();
  later.mockRestore();
});

it("refuses to unpublish when the start passes while the confirm dialog is open", async () => {
  const start = Date.now() + 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(start).toISOString(), endTime: new Date(start + 3_600_000).toISOString() });
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "取消發布" }));
  const dialog = await screen.findByRole("dialog");
  const later = vi.spyOn(Date, "now").mockReturnValue(start + 20_000);
  fireEvent.click(within(dialog).getByRole("button", { name: "examWorkspace.publish.retract" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("考試已開始，不能取消發布");
  expect(update).not.toHaveBeenCalledWith("e", { status: "draft" });
  later.mockRestore();
});

it("keeps a started exam published even after its draft start is moved later", () => {
  const past = Date.now() - 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(past).toISOString(), endTime: new Date(past + 7_200_000).toISOString() }, "?view=settings&focus=schedule");
  const later = new Date(Date.now() + 3_600_000);
  void later;
  fireEvent.keyDown(screen.getByRole("slider", { name: "開始時間" }), { key: "PageDown" });
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  expect(screen.queryByRole("menuitem", { name: "取消發布" })).toBeNull();
});

it("opens the exam settings focused on the step the teacher picked", async () => {
  renderPublish({ ...exam, startTime: "", endTime: "" });
  fireEvent.click(within(step("時段")).getByRole("button", { name: /^未設定/ }));
  await waitFor(() => expect(screen.getByTestId("search")).toHaveTextContent("view=settings&focus=schedule"));
});

it("opens the exam settings from a rules cell", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(within(step("考場規則")).getByRole("button", { name: /^簽到/ }));
  await waitFor(() => expect(screen.getByTestId("search")).toHaveTextContent("view=settings&focus=attendance"));
});

it("keeps every switch and field off the overview", () => {
  renderPublish({ ...exam, ...future });
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("shows the exam settings with the same header on the settings view", async () => {
  renderPublish({ ...exam, ...future }, "?view=settings&focus=rejoin");
  expect(screen.getByRole("button", { name: "發布考試" })).toBeEnabled();
  expect(screen.getByRole("switch", { name: "防作弊監控" })).toBeVisible();
  expect(screen.getByRole("switch", { name: "允許斷線重入" })).toBeVisible();
  expect(screen.queryByRole("region", { name: /試卷/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { expanded: false, name: /→/ }));
  await waitFor(() => expect(screen.getByTestId("search")).toHaveTextContent("view=settings&focus=schedule"));
});

it("ignores a focus it does not know", () => {
  renderPublish({ ...exam, ...future }, "?view=settings&focus=bogus");
  expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
});

it("moves the whole window to another day in one save", async () => {
  update.mockClear();
  renderPublish({ ...exam, ...future }, "?view=settings&focus=schedule");
  const day = 86_400_000;
  const next = new Date(Date.parse(future.startTime) + day);
  fireEvent.click(within(screen.getByRole("group", { name: "日期" })).getByRole("button", { name: new RegExp(`${next.getMonth() + 1}月${next.getDate()}日`) }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", {
    startTime: next.toISOString(),
    endTime: new Date(Date.parse(future.endTime) + day).toISOString(),
  }));
  expect(update).toHaveBeenCalledTimes(1);
});
