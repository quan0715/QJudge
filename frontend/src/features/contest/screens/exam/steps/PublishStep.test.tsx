import { useState } from "react";
import { ThemeProvider } from "@/shared/ui/theme/ThemeProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { saveDomainPlan } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import type { DomainPlan } from "@/core/entities/assessmentDomain.entity";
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

vi.mock("@/infrastructure/api/repositories/assessmentDomain.repository", () => ({
  getDomainPlan: async () => ({ revision: 0, domains: [] }),
  saveDomainPlan: vi.fn(async (_id: string, plan: DomainPlan) => ({ ...plan, revision: plan.revision + 1 })),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  getAudienceOptions: vi.fn(async () => [
    { id: 7, username: "112001", name: "林安" },
    { id: 9, username: "112002", name: "王明" },
  ]),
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
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider><PublishHarness contest={contest} /></ThemeProvider>
      </QueryClientProvider>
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
const tabNames = () => within(screen.getAllByRole("tablist")[0]).getAllByRole("tab").map((item) => item.textContent);
const tab = (name: string) => screen.getByRole("tab", { name });
const panel = () => screen.getAllByRole("tabpanel")[0];
const part = (name: string) => within(panel()).getByRole("region", { name });
const timing = (name: string) => within(screen.getByRole("group", { name: "計時方式" })).getByRole("button", { name });
const stage = (value: string | RegExp) => screen.getByText((_, element) =>
  element?.tagName === "P" && element.getAttribute("data-stage") !== null
  && (typeof value === "string" ? element.textContent === value : value.test(element.textContent ?? "")));
const paperLine = (text: string) => (_: string, element: Element | null) => element?.tagName === "P" && element.textContent === text;
const paperWith = (questions: ExamQuestion[]) => ({ questions, groups: [], sections: [], blocks: [] });






it("publishes a scheduled draft from a big button on the publish check, not the header", async () => {
  renderPublish({ ...exam, ...future }, "?tab=publish");
  const publish = within(panel()).getByRole("button", { name: /^發布考試/ });
  expect(publish.closest("[data-flush-edge]")).toBeNull();
  expect(publish.closest("[data-stage-row]")).not.toBeNull();
  fireEvent.click(publish);
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("發布考試？");
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "發布" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
  expect(warning).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps a draft unpublished when the publish confirmation is cancelled", async () => {
  renderPublish({ ...exam, ...future }, "?tab=publish");
  fireEvent.click(within(panel()).getByRole("button", { name: /^發布考試/ }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "button.cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(update).not.toHaveBeenCalled();
  expect(screen.queryByRole("status", { name: "考試已發布" })).toBeNull();
});

it("celebrates a publish until the teacher is done with it", async () => {
  renderPublish({ ...exam, ...future }, "?tab=publish");
  fireEvent.click(within(panel()).getByRole("button", { name: /^發布考試/ }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "發布" }));
  const done = await screen.findByRole("status", { name: "考試已發布" });
  expect(within(done).getByRole("link", { name: /體驗考試流程/ })).toHaveAttribute("href", "/classrooms/c1/contest/e/exam-preview");
  fireEvent.click(within(done).getByRole("button", { name: "完成" }));
  expect(screen.queryByRole("status", { name: "考試已發布" })).toBeNull();
});

it("asks once when the paper warning already asked", async () => {
  warning.mockResolvedValue("Missing answer");
  renderPublish({ ...exam, ...future }, "?tab=publish");
  fireEvent.click(within(panel()).getByRole("button", { name: /^發布考試/ }));
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("Missing answer");
  fireEvent.click(within(dialog).getAllByRole("button").at(-1)!);
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
});

it("keeps publication blocked while a paper warning awaits confirmation", async () => {
  warning.mockResolvedValue("Missing answer");
  renderPublish({ ...exam, ...future }, "?tab=publish");
  fireEvent.click(screen.getByRole("button", { name: /^發布考試/ }));
  expect(await screen.findByText("Missing answer")).toBeVisible();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "button.cancel" }));
  expect(update).not.toHaveBeenCalled();
});


it("says a published exam is running and how long it has left", () => {
  const start = new Date(Date.now() - 30 * 60_000).toISOString();
  const end = new Date(Date.now() + 90 * 60_000 + 30_000).toISOString();
  renderPublish({ ...exam, status: "published", startTime: start, endTime: end }, "?tab=publish");
  expect(stage("考試進行中還剩 1 時 30 分")).toBeVisible();
});

it("says a scheduled draft can be published", async () => {
  renderPublish({ ...exam, ...future }, "?tab=publish");
  expect(await screen.findByText((_, element) => element?.getAttribute("data-stage") !== null && element?.textContent === "草稿可以發布")).toBeVisible();
});

it("drops unpublish once the exam has started", () => {
  const started = { ...exam, status: "published" as const };
  const view = renderPublish(started, "?tab=publish");
  expect(screen.queryByRole("button", { name: "撤回發布" })).toBeNull();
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
  const confirmDialog = await screen.findByRole("alertdialog");
  expect(confirmDialog).toHaveTextContent("settings.confirmDelete");
  fireEvent.click(within(confirmDialog).getByRole("button", { name: "button.delete" }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("e"));
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/c1"));
});



it("refuses to unpublish once the start passes while the page is open", async () => {
  const start = Date.now() + 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(start).toISOString(), endTime: new Date(start + 3_600_000).toISOString() }, "?tab=publish");
  const later = vi.spyOn(Date, "now").mockReturnValue(start + 120_000);
  fireEvent.click(screen.getByRole("button", { name: "撤回發布" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("考試已開始，不能取消發布");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(update).not.toHaveBeenCalled();
  later.mockRestore();
});

it("refuses to unpublish when the start passes while the confirm dialog is open", async () => {
  const start = Date.now() + 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(start).toISOString(), endTime: new Date(start + 3_600_000).toISOString() }, "?tab=publish");
  fireEvent.click(screen.getByRole("button", { name: "撤回發布" }));
  const dialog = await screen.findByRole("alertdialog");
  const later = vi.spyOn(Date, "now").mockReturnValue(start + 20_000);
  fireEvent.click(within(dialog).getByRole("button", { name: "examWorkspace.publish.retract" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("考試已開始，不能取消發布");
  expect(update).not.toHaveBeenCalledWith("e", { status: "draft" });
  later.mockRestore();
});








it("splits the page into three tabs, opening on the exam settings", () => {
  renderPublish({ ...exam, ...future });
  expect(tab("考試設定").closest('[role="tablist"]')).toHaveAttribute("data-emphasis", "neutral");
  expect(tabNames()).toEqual(["考試設定", "題目設定", "發布確認"]);
  expect(tab("考試設定")).toHaveAttribute("aria-selected", "true");
  fireEvent.click(tab("題目設定"));
  expect(tab("題目設定")).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("search")).toHaveTextContent("tab=paper");
});

it("switches a published coding exam in both directions without altering the visible cutoff", async () => {
  const permissions = { ...exam.permissions!, canChangeTiming: true };
  renderPublish({ ...exam, ...future, status: "published", contestType: "coding", permissions });
  update.mockResolvedValueOnce({ ...future, endTime: "2030-05-01T04:03:00.000Z" });
  fireEvent.click(timing("彈性時段"));
  const dialog = screen.getByRole("dialog");
  const apply = within(dialog).getByText("確認變更");
  expect(within(dialog).getByRole("button", { name: "3 小時" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(within(dialog).getByRole("button", { name: "自訂" }));
  fireEvent.change(within(dialog).getByRole("spinbutton"), { target: { value: "3" } });
  fireEvent.click(apply);
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { individualDurationMinutes: 3 }));
  await waitFor(() => expect(timing("彈性時段")).toHaveAttribute("aria-pressed", "true"));
  expect(screen.getByRole("spinbutton")).toHaveValue(3);
  expect(screen.queryByRole("switch", { name: /排行榜/ })).toBeNull();
  update.mockResolvedValueOnce(future);
  fireEvent.click(timing("固定時段"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("確認變更"));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { individualDurationMinutes: null }));
  await waitFor(() => expect(timing("固定時段")).toHaveAttribute("aria-pressed", "true"));
});

it("switches a draft's timing in place, opening it for a week and giving each student the sitting's length", async () => {
  const permissions = { ...exam.permissions!, canChangeTiming: true };
  renderPublish({ ...exam, ...future, contestType: "coding", permissions });
  update.mockResolvedValueOnce({ ...future, endTime: "2030-05-01T07:00:00.000Z" });
  fireEvent.click(timing("彈性時段"));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", {
    individualDurationMinutes: 180, startTime: future.startTime, endTime: "2030-05-08T04:00:00.000Z",
  }));
  await waitFor(() => expect(timing("彈性時段")).toHaveAttribute("aria-pressed", "true"));
  expect(part("每人作答時間")).toBeVisible();
});

it("shows the timing lock after a student starts", () => {
  renderPublish({ ...exam, contestType: "coding",
    permissions: { ...exam.permissions!, canEditContest: true, canChangeTiming: false } });
  expect(screen.getByText(/已有學生開始作答/)).toBeVisible();
  expect(timing("彈性時段")).toBeDisabled();
});

it("omits standings from flexible exam settings and the publication summary", () => {
  renderPublish({ ...exam, ...future, contestType: "coding", individualDurationMinutes: 3 });
  expect(part("每人作答時間")).toBeVisible();
  expect(screen.queryByRole("switch", { name: /排行榜/ })).toBeNull();
  fireEvent.click(tab("發布確認"));
  expect(within(panel()).queryByText(/排行榜/)).toBeNull();
});

it("edits the exam settings in place, with nothing to fold or number", () => {
  renderPublish({ ...exam, ...future });
  expect(within(panel()).getAllByRole("region").map((region) => within(region).getByRole("heading").textContent))
    .toEqual(["名稱與說明", "應考對象", "考試時間", "作答設定", "實體考場設定"]);
  expect(within(part("名稱與說明")).getByRole("textbox", { name: "考試名稱" })).toBeVisible();
  expect(within(part("作答設定")).getByRole("switch", { name: "防作弊監控" })).toBeVisible();
  expect(within(panel()).queryAllByRole("button", { expanded: true })).toHaveLength(0);
  expect(within(panel()).queryByRole("radio", { name: /依序編號/ })).toBeNull();
});

it("says what each room setting does", () => {
  renderPublish({ ...exam, ...future });
  expect(screen.getByRole("switch", { name: "防作弊監控" })).toHaveAccessibleDescription(/全螢幕/);
  expect(screen.getByRole("switch", { name: "考中顯示排行榜" })).toHaveAccessibleDescription(/排名/);
});

it("enables nonblocking patrol in one write and can switch back to mandatory check-in", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.click(screen.getByRole("switch", { name: "考試簽到" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith(exam.id, {
    attendanceCheckEnabled: true, attendanceProctorOnly: true, attendancePatrol: true,
  }));
  expect(screen.getByRole("radio", { name: "監考人員巡場" })).toHaveAttribute("aria-checked", "true");
  expect(screen.queryByRole("radio", { name: "監考人員確認" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "學生自行簽到" }));
  await waitFor(() => expect(update).toHaveBeenLastCalledWith(exam.id, {
    attendanceCheckEnabled: true, attendanceProctorOnly: false, attendancePatrol: false,
  }));
});

it("preserves existing staff gates until a teacher changes the method", () => {
  renderPublish({ ...exam, ...future, attendanceCheckEnabled: true, attendanceProctorOnly: true, attendancePatrol: false });
  const room = within(part("實體考場設定"));
  expect(room.getByRole("switch", { name: "考試簽到" })).toHaveAccessibleDescription(/沿用舊設定/);
  expect(room.getAllByRole("radio", { checked: false })).toHaveLength(2);
  expect(update).not.toHaveBeenCalled();
});

it("reads the room as the settings it turns on", () => {
  renderPublish({ ...exam, ...future, attendanceCheckEnabled: true, attendancePhotoPolicy: "room_and_selfie" }, "?tab=publish");
  const room = part("實體考場設定");
  const qr = within(room).getByText("考試簽到（學生自行簽到 · 前＋後鏡頭）").closest("li")!;
  expect(within(qr).getByRole("img", { name: "開啟" })).toBeVisible();
});

it("edits the rules as markdown and previews them as students read them", async () => {
  renderPublish({ ...exam, ...future });
  const intro = part("名稱與說明");
  expect(within(intro).queryByRole("tablist", { name: "考試規則" })).toBeNull();
  fireEvent.click(within(intro).getByRole("button", { name: "新增考試規則" }));
  expect(within(intro).getByRole("tablist", { name: "考試規則" })).toHaveTextContent("編輯/預覽");
  expect(within(intro).getByRole("textbox", { name: "考試規則" })).toHaveFocus();
  fireEvent.change(within(intro).getByRole("textbox", { name: "考試規則" }), { target: { value: "# 注意事項\n\n- 不可交談" } });
  fireEvent.click(within(intro).getByRole("tab", { name: "預覽" }));
  expect(within(intro).getByRole("heading", { name: "注意事項" })).toBeVisible();
  expect(within(intro).getByText("不可交談")).toBeVisible();
  expect(within(intro).queryByRole("textbox", { name: "考試規則" })).toBeNull();
  fireEvent.click(within(intro).getByRole("tab", { name: "編輯" }));
  expect(within(intro).getByRole("textbox", { name: "考試規則" })).toHaveValue("# 注意事項\n\n- 不可交談");
});

it("keeps the rules editor open while existing rules are cleared to be retyped", () => {
  renderPublish({ ...exam, ...future, rules: "舊規則" });
  const intro = part("名稱與說明");
  const box = within(intro).getByRole("textbox", { name: "考試規則" });
  fireEvent.change(box, { target: { value: "" } });
  expect(within(intro).getByRole("textbox", { name: "考試規則" })).toBe(box);
  expect(within(intro).queryByRole("button", { name: "新增考試規則" })).toBeNull();
});

it("saves the name and settings edited in place", async () => {
  renderPublish({ ...exam, ...future });
  fireEvent.change(within(part("名稱與說明")).getByRole("textbox", { name: "考試名稱" }), { target: { value: "期末考" } });
  fireEvent.click(screen.getByRole("switch", { name: "允許斷線重入" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ allowMultipleJoins: true })));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ name: "期末考" })), { timeout: 3000 });
});

it("creates an exam-local domain in question settings without modifying the exam draft", async () => {
  renderPublish({ ...exam, ...future }, "?tab=paper");
  const section = within(part("domains.title"));
  fireEvent.click(await section.findByRole("button", { name: "domains.add" }));
  fireEvent.change(section.getByRole("textbox"), { target: { value: "  迴圈  " } });
  fireEvent.click(section.getByRole("button", { name: "domains.add" }));
  expect(await section.findByText("迴圈")).toBeVisible();
  expect(saveDomainPlan).toHaveBeenCalledWith("e", {
    revision: 0, domains: [{ name: "迴圈", questions: [] }],
  });
  expect(update).not.toHaveBeenCalled();
});

it("shows the paper as an overview that opens questions in the editor", async () => {
  getPaper.mockResolvedValue(paperWith([paperQuestions[0], { ...paperQuestions[1], questionType: "single_choice", options: ["A", "B"], correctAnswer: null }]));
  renderPublish({ ...exam, ...future }, "?tab=paper");
  expect(await within(panel()).findByText(paperLine("2 題 · 滿分 100"))).toBeVisible();
  const list = within(panel()).getByRole("list", { name: "題目" });
  const rows = within(list).getAllByRole("button");
  expect(rows[0]).toHaveTextContent(/^1Q140 分$/);
  expect(rows[1]).toHaveTextContent(/缺參考答案/);
  expect(rows[1]).toHaveAttribute("data-issue", "true");
  fireEvent.click(rows[1]);
  expect(screen.getByTestId("where")).toHaveTextContent("compose?edit_item=q2");
});

it("opens the question editor from the paper tab", () => {
  renderPublish({ ...exam, ...future }, "?tab=paper");
  fireEvent.click(within(panel()).getByRole("button", { name: /開啟題目編輯/ }));
  expect(requestStep).toHaveBeenCalledWith("compose");
});

it("saves the paper numbering after attempts have started", async () => {
  renderPublish({ ...exam, ...future, hasExamAttempts: true }, "?tab=paper");
  const numbering = within(part("題組題號")).getByRole("radiogroup", { name: "題組題號" });
  expect(numbering).toHaveAccessibleDescription(/題組/);
  expect(within(numbering).getByRole("radio", { name: /沿用題組/ })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(within(numbering).getByRole("radio", { name: /依序編號/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", expect.objectContaining({ expandQuestionNumbers: true })));
});

it("counts the questions still to fix on the paper and on the publish check", async () => {
  getPaper.mockResolvedValue(paperWith([{ ...paperQuestions[0], correctAnswer: null }, paperQuestions[1]]));
  renderPublish({ ...exam, ...future }, "?tab=paper");
  expect(await within(panel()).findByText("1 題待修正")).toBeVisible();
  fireEvent.click(tab("發布確認"));
  expect(stage("草稿1 題待修正")).toBeVisible();
});

it("jumps from what the draft lacks to the tab that holds it", async () => {
  getPaper.mockResolvedValue(paperWith(paperQuestions));
  renderPublish({ ...exam, startTime: "", endTime: "" }, "?tab=publish");
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole("button", { name: "還沒設定時段" }));
  expect(tab("考試設定")).toHaveAttribute("aria-selected", "true");
  expect(within(part("考試時間")).getByRole("button", { name: "開始日期 未設定" })).toBeVisible();
});

it("starts a new draft from an empty paper and holds publishing", async () => {
  getPaper.mockResolvedValue(paperWith([]));
  renderPublish({ ...exam, examQuestionsCount: 0, startTime: "", endTime: "" }, "?tab=publish");
  await waitFor(() => expect(getPaper).toHaveBeenCalled());
  expect(stage("草稿還沒有題目")).toBeVisible();
  expect(screen.getByRole("button", { name: /^發布考試/ })).toBeDisabled();
  fireEvent.click(tab("題目設定"));
  fireEvent.click(within(panel()).getByRole("button", { name: "開始出題" }));
  expect(requestStep).toHaveBeenCalledWith("compose");
});

it("publishes only from the publish check tab", () => {
  renderPublish({ ...exam, ...future });
  expect(screen.queryByRole("button", { name: /^發布考試/ })).toBeNull();
  fireEvent.click(tab("發布確認"));
  expect(screen.getByRole("button", { name: /^發布考試/ })).toBeEnabled();
});

it("reads each part on the publish check, with a way back to change it", async () => {
  renderPublish({ ...exam, ...future, description: "第一到五章", cheatDetectionEnabled: true }, "?tab=publish");
  expect(within(part("名稱與說明")).getByText("期中考")).toBeVisible();
  expect(within(part("名稱與說明")).getByText("第一到五章")).toBeVisible();
  expect(await within(part("試卷")).findByText(paperLine("2 題 · 滿分 100"))).toBeVisible();
  expect(within(part("試卷")).getByText("一般測驗")).toBeVisible();
  const rows = within(within(part("作答設定")).getByRole("list")).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual(["防作弊監控", "要求開啟 Webcam", "允許斷線重入", "考中顯示排行榜"]);
  expect(within(part("實體考場設定")).getAllByRole("listitem").map(row => row.textContent))
    .toEqual(["要求考生按指定座位入座", "考試簽到"]);
  expect(within(rows[0]).getByRole("img", { name: "開啟" })).toBeVisible();
  expect(within(rows[1]).getByRole("img", { name: "關閉" })).toBeVisible();
  expect(rows[1]).toHaveAttribute("data-off");
  expect(within(panel()).queryByRole("switch")).toBeNull();
  expect(within(panel()).queryByRole("textbox")).toBeNull();
  fireEvent.click(within(part("試卷")).getByRole("button", { name: "修改" }));
  expect(tab("題目設定")).toHaveAttribute("aria-selected", "true");
});

it("calls the last tab the publish status once published, and counts down", () => {
  renderPublish({ ...exam, ...future, status: "published" }, "?tab=publish");
  expect(tabNames()).toEqual(["考試設定", "題目設定", "發布狀態"]);
  expect(stage(/^已發布距開考 \d+ 天/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /^發布考試/ })).toBeNull();
});

it("retracts an early-published exam from a small button on the publish status, not the header", async () => {
  renderPublish({ ...exam, ...future, status: "published" }, "?tab=publish");
  fireEvent.click(screen.getByRole("button", { name: "更多動作" }));
  expect(screen.queryByRole("menuitem", { name: "取消發布" })).toBeNull();
  const retract = within(panel()).getByRole("button", { name: "撤回發布" });
  expect(retract.closest("[data-flush-edge]")).toBeNull();
  expect(retract.closest("[data-stage-row]")).not.toBeNull();
  fireEvent.click(retract);
  fireEvent.click(await screen.findByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});

it("lists a coding exam's problems and opens the editor from one", () => {
  const codingProblems: ContestProblemSummary[] = [
    { id: "p1", problemId: "cp1", label: "A", title: "Sum", maxScore: 100, difficulty: "easy" },
    { id: "p2", problemId: "cp2", label: "B", title: "Tree", maxScore: 200, difficulty: "hard" },
  ];
  renderPublish({ ...exam, ...future, contestType: "coding", examQuestionsCount: 0, problems: codingProblems }, "?tab=paper");
  expect(within(panel()).getByText(paperLine("2 題 · 滿分 300"))).toBeVisible();
  expect(within(panel()).getByText("程式考試")).toBeVisible();
  expect(within(panel()).queryByRole("radio")).toBeNull();
  fireEvent.click(within(panel()).getByRole("button", { name: /^BTree/ }));
  expect(requestStep).toHaveBeenCalledWith("compose");
});

it("saves the webcam requirement from the exam settings", async () => {
  renderPublish({ ...exam, ...future, cheatDetectionEnabled: true });
  fireEvent.click(screen.getByRole("switch", { name: "要求開啟 Webcam" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { webcamRequired: true }));
});

it("keeps the webcam switch off while anti-cheat is off", () => {
  renderPublish({ ...exam, ...future });
  expect(screen.getByRole("switch", { name: "要求開啟 Webcam" })).toBeDisabled();
});

it("opens the exam settings for a tab it does not know", () => {
  renderPublish({ ...exam, ...future }, "?tab=bogus&block=venue");
  expect(tab("考試設定")).toHaveAttribute("aria-selected", "true");
});

it("moves the whole window to another day in one save", async () => {
  update.mockClear();
  renderPublish({ ...exam, ...future });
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

it("keeps a started exam published after its draft window changes", () => {
  const past = Date.now() - 60_000;
  renderPublish({ ...exam, status: "published", startTime: new Date(past).toISOString(), endTime: new Date(past + 7_200_000).toISOString() });
  fireEvent.click(within(screen.getByRole("group", { name: "考試長度" })).getByRole("button", { name: "1 小時" }));
  fireEvent.click(tab("發布狀態"));
  expect(screen.queryByRole("button", { name: "撤回發布" })).toBeNull();
});

it("shows a failed save once, in the header, with a retry", async () => {
  update.mockRejectedValue(new Error("boom"));
  renderPublish({ ...exam, ...future });
  fireEvent.click(screen.getByRole("switch", { name: "允許斷線重入" }));
  const retry = await screen.findByRole("button", { name: "重試" });
  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].closest("[data-flush-edge]")).not.toBeNull();
  expect(retry.closest("[data-flush-edge]")).not.toBeNull();
  update.mockResolvedValue({});
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("shows a refused action in the header", async () => {
  update.mockRejectedValue(new Error("時段衝突"));
  renderPublish({ ...exam, ...future });
  fireEvent.click(within(screen.getByRole("group", { name: "考試長度" })).getByRole("button", { name: "1 小時" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("時段衝突");
  expect(alert.closest("[data-flush-edge]")).not.toBeNull();
});

it("leaves the student flow entry in the workspace navigation", () => {
  renderPublish({ ...exam, ...future });
  expect(screen.queryByRole("link", { name: /體驗考試流程/ })).toBeNull();
});

it("keeps both schedule fields queued for retry after a failed save", async () => {
  update.mockClear().mockRejectedValue(new Error("offline"));
  renderPublish({ ...exam, ...future });
  fireEvent.click(within(screen.getByRole("group", { name: "考試長度" })).getByRole("button", { name: "1 小時" }));
  const retry = await screen.findByRole("button", { name: "重試" });
  update.mockResolvedValue({});
  fireEvent.click(retry);
  await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
  expect(update.mock.calls[1]).toEqual(["e", { startTime: future.startTime, endTime: "2030-05-01T02:00:00.000Z" }]);
});

it("keeps the last start fixed when changing the personal duration", async () => {
  renderPublish({ ...exam, ...future, contestType: "coding", individualDurationMinutes: 60 });
  const choices = screen.getByRole("group", { name: "每人作答時間（分鐘）" });
  expect(screen.queryByRole("group", { name: "考試長度" })).toBeNull();
  fireEvent.click(within(choices).getByRole("button", { name: "2 小時" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", {
    startTime: future.startTime, endTime: "2030-05-01T05:00:00.000Z", individualDurationMinutes: 120,
  }));
});

it("enables seating and opens its workbench from the room settings", async () => {
  renderPublish({ ...exam, ...future });
  const toggle = screen.getByRole("switch", { name: "要求考生按指定座位入座" });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { seatingEnabled: true }));
  const edit = screen.getByRole("button", { name: "編輯座位表" });
  await waitFor(() => expect(edit).toBeEnabled());
  fireEvent.click(edit);
  expect(requestStep).toHaveBeenCalledWith("publish", "seating");
});

it("retains the requested duration and revision for a retry after a network failure", async () => {
  const permissions = { ...exam.permissions!, canChangeTiming: true };
  renderPublish({ ...exam, ...future, status: "published", contestType: "coding", permissions, scheduleRevision: 7 });
  update.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ...future, scheduleRevision: 8 });
  fireEvent.click(timing("彈性時段"));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "自訂" }));
  fireEvent.change(dialog.getByRole("spinbutton"), { target: { value: "3" } });
  fireEvent.click(dialog.getByText("確認變更"));
  expect(await dialog.findByRole("alert")).toBeVisible();
  expect(dialog.getByRole("spinbutton")).toHaveValue(3);
  fireEvent.click(dialog.getByText("確認變更"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(update).toHaveBeenLastCalledWith("e", { individualDurationMinutes: 3, expectedScheduleRevision: 7 });
});

it("keeps the selection across searches and saves it before publication", async () => {
  renderPublish({ ...exam, ...future, permissions: { ...exam.permissions, canEditContest: true } });
  expect(screen.getByRole("radio", { name: "全班學生" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "指定學生" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: /林安/ }));
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "112002" } });
  expect(screen.queryByRole("checkbox", { name: /林安/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /王明/ }));
  fireEvent.change(search, { target: { value: "林" } });
  expect(screen.getByRole("checkbox", { name: /林安/ })).toBeChecked();
  fireEvent.click(tab("發布確認"));
  expect(part("應考對象")).toHaveTextContent("已指定 2 人");
  fireEvent.click(screen.getByRole("button", { name: /^發布考試/ }));
  const dialog = await screen.findByRole("alertdialog");
  expect(update).toHaveBeenCalledWith("e", { assignedStudentIds: [7, 9] });
  expect(update).not.toHaveBeenCalledWith("e", { status: "published" });
  fireEvent.click(within(dialog).getByRole("button", { name: "發布" }));
  await waitFor(() => expect(update).toHaveBeenLastCalledWith("e", { status: "published", expectedAssignedStudentIds: [7, 9] }));
});

it("keeps an empty selection closed until a teacher chooses students or the whole class", async () => {
  renderPublish({ ...exam, ...future, assignedStudentIds: [], permissions: { ...exam.permissions, canEditContest: true } }, "?tab=publish");
  expect(screen.getByRole("button", { name: /^發布考試/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /至少選擇/ }));
  fireEvent.click(screen.getByRole("radio", { name: "全班學生" }));
  fireEvent.click(tab("發布確認"));
  fireEvent.click(screen.getByRole("button", { name: /^發布考試/ }));
  await screen.findByRole("alertdialog");
  expect(update).toHaveBeenCalledWith("e", { assignedStudentIds: null });
});

it("shows the assigned students read-only after publication", async () => {
  renderPublish({ ...exam, ...future, status: "published", assignedStudentIds: [7],
    permissions: { ...exam.permissions, canEditContest: true } });
  expect(await screen.findByRole("checkbox", { name: /林安/ })).toBeDisabled();
  expect(screen.queryByRole("checkbox", { name: /王明/ })).toBeNull();
  expect(screen.queryByRole("radio", { name: "全班學生" })).toBeNull();
});

it("only allows removing stale choices from a locked draft with permission", async () => {
  renderPublish({ ...exam, ...future, assignedStudentIds: [7, 99],
    permissions: { ...exam.permissions, canEditContest: true, canEditAudience: false, canPruneAudience: true } });
  const remove = await screen.findByRole("button", { name: "移除失效的選項" });
  expect(screen.getByRole("checkbox", { name: /林安/ })).toBeDisabled();
  expect(screen.queryByRole("checkbox", { name: /王明/ })).toBeNull();
  expect(screen.queryByRole("radio", { name: "全班學生" })).toBeNull();
  fireEvent.click(remove);
  fireEvent.click(tab("發布確認"));
  fireEvent.click(screen.getByRole("button", { name: /^發布考試/ }));
  await screen.findByRole("alertdialog");
  expect(update).toHaveBeenCalledWith("e", { assignedStudentIds: [7] });
});

it("does not offer pruning a stale assignment with an attempt", async () => {
  renderPublish({ ...exam, ...future, assignedStudentIds: [7, 99],
    permissions: { ...exam.permissions, canEditContest: true, canEditAudience: false, canPruneAudience: false } });
  expect(await screen.findByRole("checkbox", { name: /林安/ })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "移除失效的選項" })).toBeNull();
});
