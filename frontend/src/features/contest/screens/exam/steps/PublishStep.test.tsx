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
const blockNames = () => screen.getAllByRole("region").map((region) => within(region).getByRole("heading").textContent);
const block = (name: string) => screen.getByRole("region", { name: new RegExp("^" + name) });
const head = (name: string) => within(block(name)).getByRole("button", { name: new RegExp("^" + name) });
const stage = (value: string | RegExp) => screen.getByText((_, element) =>
  element?.tagName === "P" && element.getAttribute("data-stage") !== null
  && (typeof value === "string" ? element.textContent === value : value.test(element.textContent ?? "")));
const paperWith = (questions: ExamQuestion[]) => ({ questions, groups: [], sections: [], blocks: [] });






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








it("lays the exam out as four blocks, all folded to a summary", async () => {
  renderPublish({ ...exam, ...future, description: "第一到五章" });
  expect(blockNames()).toEqual(["測驗", "試卷", "時段", "考場設定"]);
  expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
  expect(within(block("測驗")).getByText("期中考")).toBeVisible();
  expect(within(block("測驗")).getByText("第一到五章")).toBeVisible();
  expect(await within(block("試卷")).findByText("2 題 · 滿分 100")).toBeVisible();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("opens one block at a time in place", () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(head("測驗"));
  expect(head("測驗")).toHaveAttribute("aria-expanded", "true");
  expect(block("測驗")).toHaveAttribute("data-active");
  expect(within(block("測驗")).getByRole("textbox", { name: "考試規則" })).toBeVisible();
  fireEvent.click(head("考場設定"));
  expect(head("測驗")).toHaveAttribute("aria-expanded", "false");
  expect(within(block("考場設定")).getByRole("switch", { name: "防作弊監控" })).toBeVisible();
  fireEvent.click(head("考場設定"));
  expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
});

it("walks from one block to the next", () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(head("測驗"));
  fireEvent.click(within(block("測驗")).getByRole("button", { name: "下一步" }));
  expect(head("試卷")).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(head("考場設定"));
  fireEvent.click(within(block("考場設定")).getByRole("button", { name: "完成" }));
  expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
});

it("saves the name and settings edited in a block", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(head("測驗"));
  fireEvent.change(within(block("測驗")).getByRole("textbox", { name: "考試名稱" }), { target: { value: "期末考" } });
  fireEvent.click(head("考場設定"));
  fireEvent.click(screen.getByRole("switch", { name: "允許斷線重入" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ allowMultipleJoins: true })));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ name: "期末考" })), { timeout: 3000 });
});

it("lists the questions with their prompts once the paper is open", async () => {
  getPaper.mockResolvedValue(paperWith([paperQuestions[0], { ...paperQuestions[1], questionType: "single_choice", options: ["A", "B"], correctAnswer: null }]));
  renderPublish({ ...exam, ...future }, "?block=paper");
  const list = await within(block("試卷")).findByRole("list", { name: "題目" });
  const rows = within(list).getAllByRole("button");
  expect(rows[0]).toHaveTextContent(/^1Q140 分$/);
  expect(rows[1]).toHaveTextContent(/缺參考答案/);
  expect(rows[1]).toHaveAttribute("data-issue", "true");
  fireEvent.click(rows[1]);
  expect(screen.getByTestId("where")).toHaveTextContent("compose?edit_item=q2");
});

it("counts the questions still to fix in the folded paper", async () => {
  getPaper.mockResolvedValue(paperWith([{ ...paperQuestions[0], correctAnswer: null }, paperQuestions[1]]));
  renderPublish({ ...exam, ...future });
  expect(await within(block("試卷")).findByText("1 題待修正")).toBeVisible();
  expect(stage("草稿1 題待修正")).toBeVisible();
});

it("opens the block the draft is missing from the stage line", async () => {
  getPaper.mockResolvedValue(paperWith(paperQuestions));
  renderPublish({ ...exam, startTime: "", endTime: "" });
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole("button", { name: "還沒設定時段" }));
  expect(head("時段")).toHaveAttribute("aria-expanded", "true");
  expect(within(block("時段")).getByRole("button", { name: /^開始日期 未設定/ })).toBeVisible();
});

it("starts a new draft from an empty paper", async () => {
  getPaper.mockResolvedValue(paperWith([]));
  renderPublish({ ...exam, examQuestionsCount: 0, startTime: "", endTime: "" });
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  expect(stage("草稿還沒有題目")).toBeVisible();
  fireEvent.click(head("試卷"));
  fireEvent.click(within(block("試卷")).getByRole("button", { name: "開始出題" }));
  expect(requestStep).toHaveBeenCalledWith("compose");
  expect(screen.getByRole("button", { name: "發布考試" })).toBeDisabled();
});

it("says an early-published exam is counting down and drops the done checks", async () => {
  renderPublish({ ...exam, ...future, status: "published" });
  expect(stage(/^已發布距開考 \d+ 天/)).toBeVisible();
  expect(screen.queryAllByRole("img", { name: "完成" })).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "發布考試" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "取消發布" }));
  fireEvent.click(await screen.findByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});

it("lists a coding exam's problems and opens the editor from one", () => {
  const codingProblems: ContestProblemSummary[] = [
    { id: "p1", problemId: "cp1", label: "A", title: "Sum", maxScore: 100, difficulty: "easy" },
    { id: "p2", problemId: "cp2", label: "B", title: "Tree", maxScore: 200, difficulty: "hard" },
  ];
  renderPublish({ ...exam, ...future, contestType: "coding", examQuestionsCount: 0, problems: codingProblems }, "?block=paper");
  expect(within(block("題目")).getByText("2 題 · 滿分 300")).toBeVisible();
  fireEvent.click(within(block("題目")).getByRole("button", { name: /^BTree/ }));
  expect(requestStep).toHaveBeenCalledWith("compose");
});

it("keeps the switches off while anti-cheat is off, and picks the numbering", async () => {
  renderPublish({ ...exam, ...future }, "?block=venue");
  expect(screen.getByRole("switch", { name: "要求開啟 Webcam" })).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "1. 2. 3." }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ expandQuestionNumbers: true })));
});

it("ignores a block it does not know, and the old settings view", () => {
  renderPublish({ ...exam, ...future }, "?view=settings&block=bogus");
  expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
  expect(blockNames()).toHaveLength(4);
});

it("moves the whole window to another day in one save", async () => {
  update.mockClear();
  renderPublish({ ...exam, ...future }, "?block=schedule");
  const day = 86_400_000;
  const next = new Date(Date.parse(future.startTime) + day);
  fireEvent.click(screen.getByRole("button", { name: /^開始日期/ }));
  fireEvent.click(within(screen.getByRole("grid", { name: "開始日期" })).getByRole("button", { name: new RegExp(`${next.getMonth() + 1}月${next.getDate()}日`) }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", {
    startTime: next.toISOString(),
    endTime: new Date(Date.parse(future.endTime) + day).toISOString(),
  }));
  expect(update).toHaveBeenCalledTimes(1);
});

it("keeps a started exam published after its draft start is moved later", () => {
  const past = Date.now() - 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(past).toISOString(), endTime: new Date(past + 7_200_000).toISOString() }, "?block=schedule");
  fireEvent.click(screen.getByRole("button", { name: "開始晚 5 分鐘" }));
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  expect(screen.queryByRole("menuitem", { name: "取消發布" })).toBeNull();
});

it("opens the student preview in a new tab", () => {
  renderPublish({ ...exam, ...future });
  const link = screen.getByRole("link", { name: /學生預覽/ });
  expect(link).toHaveAttribute("href", "/classrooms/c1/contest/e/exam-preview");
  expect(link).toHaveAttribute("target", "_blank");
});

it("folds the room settings into the same cells as when open, each with its state", () => {
  renderPublish({ ...exam, ...future, cheatDetectionEnabled: true, attendanceCheckEnabled: true, attendancePhotoPolicy: "room_and_selfie" });
  const room = block("考場設定");
  const cell = (name: string) => within(room).getByText(name).closest("[data-cell]");
  expect(cell("防作弊監控")).toHaveTextContent("開啟");
  expect(cell("允許斷線重入")).toHaveTextContent("關閉");
  expect(cell("允許斷線重入")).toHaveAttribute("data-state", "off");
  expect(cell("QR 簽到簽退")).toHaveTextContent("開啟・前＋後鏡頭");
  expect(cell("題號")).toHaveTextContent("1(a). 1(b).");
  expect(within(room).queryByRole("switch")).toBeNull();
  fireEvent.click(head("考場設定"));
  expect(within(block("考場設定")).getByRole("switch", { name: "允許斷線重入" })).toBeVisible();
});
