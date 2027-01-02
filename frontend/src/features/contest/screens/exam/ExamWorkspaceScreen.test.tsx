import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ExamWorkspaceScreen from "./ExamWorkspaceScreen";

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return { useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }), initReactI18next: { type: "3rdParty", init: () => {} } };
});

const root = "/classrooms/c/contest/e/admin";
const contest = {
  id: "e", name: "期末考", seatingEnabled: false, cheatDetectionEnabled: true, contestType: "paper_exam", status: "published",
  startTime: "2020-01-01", endTime: "2090-01-01", resultsPublished: false,
  currentUserRole: "owner", permissions: { canEditContest: false },
};
const state = { contest: { ...contest }, locked: false, initialLoading: false, rosterAvailable: true, rosterStale: false, started: 2 };
const retryRoster = vi.fn();
const leave = vi.hoisted(() => ({ flush: undefined as undefined | (() => Promise<void>), showToast: vi.fn() }));
vi.mock("@/shared/contexts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/contexts")>()),
  useToast: () => ({ showToast: leave.showToast }),
}));
vi.mock("./steps/ComposeStep", async () => {
  const { useContext, useEffect } = await import("react");
  const { ExamWorkspaceSlots } = await import("./ExamWorkspaceSlots");
  function ComposeStepStub() {
    const register = useContext(ExamWorkspaceSlots)?.registerBeforeLeave;
    useEffect(() => (leave.flush && register ? register(leave.flush) : undefined), [register]);
    return <><button data-navigation>Next question</button><input aria-label="Question editor" /></>;
  }
  return { default: ComposeStepStub };
});
vi.mock("./steps/PublishStep", async () => {
  const { useRequestExamStep } = await import("./ExamWorkspaceSlots");
  function PublishStepStub() {
    const requestStep = useRequestExamStep();
    return (
      <>
        <button type="button" data-navigation="" onClick={() => requestStep("compose")}>
          前往考卷編輯
        </button>
        <input aria-label="Schedule editor" />
      </>
    );
  }
  return { default: PublishStepStub };
});
vi.mock("./steps/ProctorStep", () => ({ default: () => <p>Monitoring</p> }));
vi.mock("./steps/ResultsStep", () => ({ default: () => null }));
vi.mock("./students/StudentDrawer", () => ({
  default: ({ studentId, onClose }: { studentId: string; onClose: () => void }) => <div role="dialog" aria-label={"Student " + studentId}><button onClick={onClose}>Close drawer</button></div>,
}));
vi.mock("../../components/admin/ContestExportDialog", () => ({
  default: ({ open, contestId }: { open: boolean; contestId: string }) =>
    open ? <div role="dialog" aria-label="匯出檔案" data-contest-id={contestId} /> : null,
}));
const summary = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({ getExamDashboardSummary: summary }));
vi.mock("@/features/contest/contexts", () => {
  const Provider = ({ children }: { children: ReactNode }) => children;
  return {
    ContestProvider: Provider, ContestAdminProvider: Provider,
    useContest: () => ({ contest: state.contest }),
    useContestAdmin: () => ({ participants: Array.from({ length: state.started }, (_, i) => ({ userId: String(i + 1), username: "s" + (i + 1), displayName: "學生" + (i + 1), examStatus: state.locked && !i ? "locked" : "in_progress" })), participantsStale: state.rosterStale, initialLoading: state.initialLoading, participantsLoaded: state.rosterAvailable, refreshParticipants: retryRoster }),
  };
});
vi.mock("@/features/contest/hooks/useAdminParticipantsPolling", () => ({ useAdminParticipantsPolling: () => {} }));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherBrand: () => null, TeacherClassroomSwitcher: () => null, TeacherWorkspaceActions: () => null,
  TeacherWorkspaceFrame: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({ AiAssistantNavButton: () => null }));
vi.mock("@/features/app/components/workspace/SidebarAccount", () => ({ SidebarAccount: () => null }));
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: async () => ({ id: "c", name: "班級", contests: [{ contestId: "e", contestName: "期末考" }] }),
}));
vi.mock("@/shared/contexts/PageContext", () => ({ usePublishPageContext: () => {} }));
const teacher = vi.hoisted(() => ({ id: 7, role: "teacher" }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: teacher }) }));
vi.mock("@/features/app/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({ right: { isAllowed: true, isDisabled: false } }),
}));
const appealState = vi.hoisted(() => ({ appeals: [] as Array<{ id: number; status: string; waiting_for: string }>, refreshKeys: [] as number[] }));
vi.mock("@/features/contest/hooks/useGradeAppeals", () => ({
  useGradeAppeals: (_contestId: string, enabled: boolean, refreshKey = 0) => {
    appealState.refreshKeys.push(refreshKey);
    return { appeals: enabled ? appealState.appeals : [] };
  },
}));
function Location() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return <><output data-testid="location">{pathname}{search}</output><button onClick={() => navigate(-1)}>Browser back</button></>;
}
function start(path: string, { agentAllowed = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["agent-access", teacher.id], { allowed: agentAllowed });
  const tree = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Location />
        <Routes>
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/:step?" element={<ExamWorkspaceScreen />} />
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/students/:studentId?" element={<ExamWorkspaceScreen section="students" />} />
          <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>Exam home</p>} />
          <Route path="/agent" element={<p>Agent workspace</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(tree());
  return () => result.rerender(tree());
}
beforeEach(() => { state.contest = { ...contest }; state.locked = false; state.initialLoading = false; state.rosterAvailable = true; state.rosterStale = false; state.started = 2; retryRoster.mockClear(); summary.mockReset(); leave.flush = undefined; leave.showToast.mockClear(); appealState.appeals = []; appealState.refreshKeys = []; vi.mocked(window.localStorage.getItem).mockReturnValue("false"); });

it("opens the bare exam address on the phase the exam is in", async () => {
  start(root);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
  expect(await screen.findByText("Monitoring")).toBeVisible();
});

it("lists the three phases in the sidebar and marks the open one", async () => {
  start(root + "/proctor");
  const phases = within(await screen.findByRole("navigation", { name: "考試入口" })).getAllByRole("list")[0];
  const links = ["準備", "監考", "成績"].map((name) =>
    within(phases).getByRole("link", { name: new RegExp("^" + name + "(，|$)") }),
  );
  expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, "page", null]);
  expect(screen.getByRole("heading", { level: 1, name: "監考" })).toBeVisible();
  fireEvent.click(within(phases).getByRole("link", { name: /^成績/ }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it("previews a phase without leaving the editor and respects a failed save on a subpage link", async () => {
  const flush = vi.fn().mockRejectedValue(new Error("無法儲存變更"));
  leave.flush = flush;
  start(root + "/compose");
  const editor = await screen.findByLabelText("Question editor");
  fireEvent.change(editor, { target: { value: "尚未儲存" } });
  const sidebar = within(await screen.findByRole("navigation", { name: "考試入口" }));
  const toggle = sidebar.getByRole("button", { name: "展開成績子項目" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(sidebar.queryByRole("link", { name: "成績表" })).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(sidebar.queryByRole("link", { name: "題目編輯" })).toBeNull();
  expect(sidebar.getByRole("link", { name: "準備" })).toHaveAttribute("aria-current", "step");
  expect(flush).not.toHaveBeenCalled();
  expect(screen.getByTestId("location")).toHaveTextContent(root + "/compose");
  fireEvent.click(sidebar.getByRole("link", { name: "成績表" }));
  await waitFor(() => expect(leave.showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error" })));
  expect(flush).toHaveBeenCalledOnce();
  expect(screen.getByTestId("location")).toHaveTextContent(root + "/compose");
  expect(editor).toHaveValue("尚未儲存");
  fireEvent.click(sidebar.getByRole("button", { name: "收合成績子項目" }));
  expect(sidebar.queryByRole("link", { name: "成績表" })).toBeNull();
});

it("follows a disclosed subpage and restores the selected group on browser back", async () => {
  start(root + "/publish");
  const sidebar = within(await screen.findByRole("navigation", { name: "考試入口" }));
  fireEvent.click(sidebar.getByRole("button", { name: "展開成績子項目" }));
  fireEvent.click(sidebar.getByRole("link", { name: "成績表" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results?mode=table"));
  expect(sidebar.getByRole("link", { name: "成績表" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("button", { name: "Browser back" }));
  expect(await sidebar.findByRole("link", { name: "題目編輯" })).toBeVisible();
  expect(sidebar.queryByRole("link", { name: "成績表" })).toBeNull();
});

it("keeps all and only the current phase's subpages when collapsing a preview", async () => {
  state.contest = { ...contest, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [] });
  start(root + "/results?mode=table");
  const sidebar = within(await screen.findByRole("navigation", { name: "考試入口" }));
  expect(sidebar.queryByText("已結束")).toBeNull();
  fireEvent.click(sidebar.getByRole("button", { name: "展開準備子項目" }));
  expect(sidebar.getByRole("link", { name: "題目編輯" })).toBeVisible();
  fireEvent.click(sidebar.getByRole("button", { name: "收合側欄" }));
  expect(sidebar.queryByRole("link", { name: "題目編輯" })).toBeNull();
  expect(sidebar.getByRole("link", { name: "成績表" })).toHaveAttribute("aria-current", "page");
  expect(sidebar.getByRole("link", { name: "批改工作台" })).toBeVisible();
  fireEvent.click(sidebar.getByRole("link", { name: "準備" }));
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(root + "/publish"));
  expect(sidebar.getByRole("link", { name: "題目編輯" })).toBeVisible();
  expect(sidebar.queryByRole("link", { name: "成績表" })).toBeNull();
  expect(sidebar.queryByRole("link", { name: "批改工作台" })).toBeNull();
  fireEvent.click(sidebar.getByRole("button", { name: "展開側欄" }));
  expect(sidebar.getByRole("button", { name: "收合準備子項目" })).toHaveAttribute("aria-expanded", "true");
});

it("keeps the exam's state and urgent-only phase signals in the sidebar", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByText(/^剩 /)).toBeVisible();
  const monitor = within(sidebar).getByRole("link", { name: "監考" });
  expect(monitor).toHaveAttribute("aria-current", "page");
  expect(monitor).toHaveAccessibleDescription("2 人作答中");
  expect(within(sidebar).getByRole("link", { name: "準備" })).toBeVisible();
  expect(within(sidebar).queryByText("0 題")).toBeNull();
});

it("titles the sidebar with the exam's name and no type badge", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByRole("heading", { level: 2, name: contest.name })).toBeVisible();
  expect(within(sidebar).queryByText("一般測驗")).toBeNull();
  expect(within(sidebar).queryByRole("button", { name: "切換學生" })).toBeNull();
});

it("links back to the classroom by a plain label, not the classroom's name", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(within(sidebar).getByRole("link", { name: "返回教室" })).toHaveTextContent("返回教室");
  expect(within(sidebar).queryByText("班級")).toBeNull();
});
it("opens a student over the current step from the address", async () => {
  start(root + "/proctor?student=42");
  expect(await screen.findByRole("dialog", { name: "Student 42" })).toBeVisible();
  expect(screen.getByText("Monitoring")).toBeVisible();
  expect(screen.getByRole("link", { name: /^監考/ })).toHaveAttribute("aria-current", "page");
});

it("closes the student and stays on the step", async () => {
  start(root + "/proctor?student=42");
  fireEvent.click(await screen.findByRole("button", { name: "Close drawer" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("sends an old case address to the results with the student open", async () => {
  start(root + "/students/42");
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results?student=42"));
  expect(screen.queryByRole("link", { name: "學生" })).toBeNull();
});

it("sends the old student list address to the results", async () => {
  start(root + "/students");
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it("opens the current phase for a legacy link with no matching step", async () => {
  start(root + "?panel=overview");
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
});

it.each([
  ["panel=grading", "/results"],
  ["panel=ai-grading&ai_grading_question=q&ai_session_id=s", "/results?ai_session_id=s&grading_question=q"],
  ["panel=clarifications", "/proctor"],
  ["panel=overview&tab=clarifications", "/proctor"],
  ["panel=grading&grading_view=matrix", "/results?grading_view=matrix&tab=standings"],
])("preserves the destination of %s", async (query, expected) => {
  start(root + "?" + query);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + expected));
});

it("redirects unauthorized students without mounting controls", async () => {
  state.contest.currentUserRole = "student";
  start(root + "/grade");
  expect(await screen.findByText("Exam home")).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
});

function attemptEdit(label: string) {
  const editor = screen.getByLabelText(label);
  return fireEvent.pointerDown(editor);
}

it("goes straight to an edit step and shows it without asking", async () => {
  start(root + "/proctor");
  fireEvent.click(await screen.findByRole("link", { name: /^準備/ }));
  expect(await screen.findByLabelText("Schedule editor")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "前往考卷編輯" }));
  expect(await screen.findByLabelText("Question editor")).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it.each([
  ["/compose", "Question editor"], ["/publish", "Schedule editor"],
  ["?panel=problem_editor", "Question editor"], ["?panel=settings", "Schedule editor"],
])("asks on the first edit after direct or legacy entry %s", async (entry, label) => {
  start(root + entry);
  expect(await screen.findByLabelText(label)).toBeVisible();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(attemptEdit(label)).toBe(false);
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("已有 2 位學生作答");
  fireEvent.click(screen.getByRole("button", { name: "繼續修改" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByLabelText(label)).toHaveFocus();
  expect(attemptEdit(label)).toBe(true);
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("keeps showing the step when the teacher cancels and asks again on the next edit", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  attemptEdit("Question editor");
  fireEvent.click(await screen.findByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(screen.getByLabelText("Question editor")).toBeVisible();
  expect(fireEvent.keyDown(screen.getByLabelText("Question editor"), { key: "a" })).toBe(false);
  expect(await screen.findByRole("alertdialog")).toBeVisible();
});

it("lets the teacher navigate and move focus without asking", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  expect(fireEvent.pointerDown(screen.getByRole("button", { name: "Next question" }))).toBe(true);
  expect(fireEvent.keyDown(screen.getByLabelText("Question editor"), { key: "Tab" })).toBe(true);
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("stops drags from starting before the edit is confirmed", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  const moved = vi.fn();
  window.addEventListener("pointermove", moved);
  fireEvent.pointerMove(screen.getByRole("button", { name: "Next question" }));
  window.removeEventListener("pointermove", moved);
  expect(moved).not.toHaveBeenCalled();
});

it("asks again after leaving the step", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  attemptEdit("Question editor");
  fireEvent.click(await screen.findByRole("button", { name: "繼續修改" }));
  fireEvent.click(within(screen.getByRole("navigation", { name: "考試入口" })).getByRole("link", { name: /^準備/ }));
  await screen.findByLabelText("Schedule editor");
  attemptEdit("Schedule editor");
  expect(await screen.findByRole("alertdialog")).toBeVisible();
});

it("offers a roster retry on edit when the roster is unknown and asks once it loads", async () => {
  state.rosterAvailable = false;
  const refresh = start(root + "/publish");
  expect(await screen.findByLabelText("Schedule editor")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  attemptEdit("Schedule editor");
  expect(await screen.findByRole("alert")).toHaveTextContent("無法載入考生名單");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重試" }));
  expect(retryRoster).toHaveBeenCalledOnce();
  state.rosterAvailable = true;
  state.started = 3;
  refresh();
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("已有 3 位學生作答");
});

it("keeps an editor that opened with no affected students editable after a later refresh", async () => {
  state.started = 0;
  const refresh = start(root + "/compose");
  const editor = await screen.findByLabelText("Question editor");
  expect(attemptEdit("Question editor")).toBe(true);
  fireEvent.change(editor, { target: { value: "Unsaved draft" } });
  state.rosterStale = true;
  state.started = 1;
  refresh();
  expect(screen.getByLabelText("Question editor")).toHaveValue("Unsaved draft");
  expect(attemptEdit("Question editor")).toBe(true);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it.each([
  ["a draft", { status: "draft" }],
  ["an exam that has not started", { startTime: "2089-01-01" }],
])("never asks for %s, even when the roster failed to load", async (_label, patch) => {
  state.contest = { ...contest, ...patch };
  state.rosterAvailable = false;
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  expect(attemptEdit("Question editor")).toBe(true);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("shows the pending appeal count next to grading once results are out", async () => {
  state.contest = { ...contest, endTime: "2020-01-02", resultsPublished: true };
  summary.mockResolvedValue({ questions: [] });
  appealState.appeals = [
    { id: 1, status: "open", waiting_for: "staff" },
    { id: 2, status: "open", waiting_for: "student" },
    { id: 3, status: "closed", waiting_for: "student" },
  ];
  start(root + "/results");
  expect(await screen.findByText(/申訴 2/)).toBeVisible();
});

it("refreshes the appeal count when the window regains focus", async () => {
  state.contest = { ...contest, endTime: "2020-01-02", resultsPublished: true };
  summary.mockResolvedValue({ questions: [] });
  start(root + "/results");
  await screen.findByRole("heading", { level: 1 });
  fireEvent.focus(window);
  await waitFor(() => expect(appealState.refreshKeys.at(-1)).toBe(1));
});

it("leaves the appeal count off before results are released", async () => {
  state.contest = { ...contest, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [] });
  appealState.appeals = [{ id: 1, status: "open", waiting_for: "staff" }];
  start(root + "/grade");
  await screen.findByRole("heading", { level: 1 });
  expect(screen.queryByText(/申訴/)).toBeNull();
});

it("opens the mock exam from the sidebar in a new tab", async () => {
  start(root + "/publish");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  const previewLink = within(sidebar).getByRole("link", { name: "體驗考試流程" });
  expect(previewLink).toHaveAttribute("href", "/classrooms/c/contest/e/exam-preview");
  expect(previewLink).toHaveAttribute("target", "_blank");
});

it("opens ContestExportDialog from the sidebar export action", async () => {
  start(root + "/publish");
  const exportBtn = await screen.findByRole("button", { name: "匯出檔案" });
  fireEvent.click(exportBtn);
  const dialog = await screen.findByRole("dialog", { name: "匯出檔案" });
  expect(dialog).toBeVisible();
  expect(dialog).toHaveAttribute("data-contest-id", "e");
});

it("shows the grading workbench under results and moves between it and the overview", async () => {
  state.contest = { ...contest, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [] });
  start(root + "/results");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: /^批改(，|$)/ })).toBeNull();
  expect(within(sidebar).getByRole("link", { name: /^成績(，|$)/ })).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(sidebar).getByRole("link", { name: "批改工作台" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results?mode=work"));
  expect(within(sidebar).getByRole("link", { name: "批改工作台" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { level: 1, name: "批改工作台" })).toBeInTheDocument();
  expect(within(sidebar).getByRole("link", { name: /^成績(，|$)/ })).toHaveAttribute("aria-current", "step");
  fireEvent.click(within(sidebar).getByRole("link", { name: /^成績(，|$)/ }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it.each([
  ["/grade", "paper_exam", "/results"],
  ["/grade?mode=work&grading_question=q1", "paper_exam", "/results?mode=work&grading_question=q1"],
  ["/grade?view=appeals", "paper_exam", "/results?mode=work"],
  ["/grade", "coding", "/results?mode=submissions"],
] as const)("sends the retired grade address %s on a %s exam to %s", async (path, contestType, expected) => {
  state.contest = { ...contest, contestType, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [] });
  start(root + path);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + expected));
});

it("links to patrol only when enabled", async () => {
  state.contest = { ...contest, attendancePatrol: true, attendanceCheckEnabled: true };
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByRole("link", { name: "巡場確認" })).toHaveAttribute("href", root + "/proctor?view=patrol");
});

it("lists a running coding exam's submissions under proctoring", async () => {
  state.contest = { ...contest, contestType: "coding" };
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: "巡場確認" })).toBeNull();
  expect(within(sidebar).queryByRole("link", { name: "排行榜" })).toBeNull();
  expect(within(sidebar).getByRole("link", { name: "提交列表" })).toHaveAttribute("href", root + "/proctor?view=submissions");
});

it.each(["paper_exam", "coding"] as const)("omits the standings entry for unranked %s exams", async (contestType) => {
  state.contest = { ...contest, contestType, individualDurationMinutes: contestType === "coding" ? 30 : undefined };
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: "排行榜" })).toBeNull();
});

it("lists an ended coding exam's submissions under results", async () => {
  state.contest = { ...contest, contestType: "coding", endTime: "2020-01-02" };
  start(root + "/results");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByRole("link", { name: "提交列表" })).toHaveAttribute("href", root + "/results?mode=submissions");
});

it("opens question editing under preparation and goes back to the preparation overview from its row", async () => {
  start(root + "/publish");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  fireEvent.click(within(sidebar).getByRole("link", { name: "題目編輯" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/compose"));
  expect(within(sidebar).getByRole("link", { name: "題目編輯" })).toHaveAttribute("aria-current", "page");
  expect(within(sidebar).getByRole("link", { name: /^準備/ })).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("heading", { level: 1, name: "題目編輯" })).toBeVisible();
  expect(screen.queryByRole("link", { name: /返回準備頁/ })).toBeNull();
  fireEvent.click(within(sidebar).getByRole("link", { name: /^準備/ }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/publish"));
});

it("keeps the grading sub-items off other phases", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: "批改列表" })).toBeNull();
});

it("opens the exam events as their own proctoring page, with a full sidebar", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  fireEvent.click(within(sidebar).getByRole("link", { name: "異常事件" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor?view=events"));
  expect(within(sidebar).getByRole("link", { name: "異常事件" })).toHaveAttribute("aria-current", "page");
  expect(within(sidebar).getByRole("link", { name: /^監考(，|$)/ })).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("heading", { level: 1, name: "異常事件" })).toBeVisible();
  expect(within(sidebar).getByRole("heading", { level: 2 })).toBeVisible();
  fireEvent.click(within(sidebar).getByRole("link", { name: /^監考(，|$)/ }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
});

it("keeps the roster selected for an in-room exam opened with a saved live URL", async () => {
  state.contest = { ...contest, cheatDetectionEnabled: false };
  start(root + "/proctor?mode=live");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: "即時監考" })).toBeNull();
  expect(within(sidebar).getByRole("link", { name: /^監考(，|$)/ })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("heading", { name: "即時監考" })).toBeNull();
});

it("shows the proctoring overview and live view under proctoring and moves between them", async () => {
  start(root + "/proctor");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByRole("link", { name: /^監考(，|$)/ })).toHaveAttribute("aria-current", "page");
  fireEvent.click(within(sidebar).getByRole("link", { name: "即時監考" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor?mode=live"));
  expect(within(sidebar).getByRole("link", { name: "即時監考" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { level: 1, name: "即時監考" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "返回監考頁" })).toBeNull();
  fireEvent.click(within(sidebar).getByRole("link", { name: /^監考(，|$)/ }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
});

it("opens the results table as a view under results", async () => {
  start(root + "/results?mode=table");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).getByRole("link", { name: "成績表" })).toHaveAttribute("href", root + "/results?mode=table");
  expect(screen.getByRole("heading", { level: 1, name: "成績表" })).toBeVisible();
});

it("links back to the classroom from the dossier cover and drops settled noise", async () => {
  state.contest = { ...contest, contestType: "coding", endTime: "2020-01-02", resultsPublished: true };
  start(root + "/publish");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  const backLink = await within(sidebar).findByRole("link", { name: "返回教室" });
  expect(backLink).toHaveAttribute("href", "/classrooms/c");
  expect(within(sidebar).queryByText("程式考試")).toBeNull();
  expect(within(sidebar).queryByText("自動評分")).toBeNull();
  expect(within(sidebar).queryByText("已公布")).toBeNull();
});

it("uses edit questions as the flush CTA for draft exams", async () => {
  state.contest = { ...contest, status: "draft" };
  start(root + "/publish");
  const draftCta = await screen.findByTestId("exam-sidebar-quick-action");
  expect(draftCta).toHaveTextContent("編輯題目");
  fireEvent.click(draftCta);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/compose"));
});

it("uses live proctoring as the flush CTA while an exam is running", async () => {
  state.contest = { ...contest };
  start(root + "/proctor");
  const liveCta = await screen.findByTestId("exam-sidebar-quick-action");
  expect(liveCta).toHaveTextContent("進入即時監考");
  fireEvent.click(liveCta);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor?mode=live"));
});

it("surfaces urgent pending grading signal and continue-grading CTA after an exam ends", async () => {
  state.contest = { ...contest, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [{ subjective_stats: { graded_count: 6, pending_count: 4 } }] });
  start(root + "/publish");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(await within(sidebar).findByText("待批 4")).toBeVisible();
  const gradeCta = within(sidebar).getByTestId("exam-sidebar-quick-action");
  expect(gradeCta).toHaveTextContent("繼續批改 (4)");
  fireEvent.click(gradeCta);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results?mode=work"));
});

it("returns from automatic coding submissions to results without publishing", async () => {
  state.contest = { ...contest, contestType: "coding", automaticResults: true, endTime: "2020-01-02", resultsPublished: false };
  summary.mockResolvedValue({ questions: [] });
  start(root + "/results?mode=submissions");
  const cta = await screen.findByTestId("exam-sidebar-quick-action");
  expect(cta).toHaveTextContent("查看成績報表");
  fireEvent.click(cta);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it("uses view results as the flush CTA once an exam is settled", async () => {
  state.contest = { ...contest, contestType: "coding", endTime: "2020-01-02", resultsPublished: true };
  start(root + "/publish");
  const resultsCta = await screen.findByTestId("exam-sidebar-quick-action");
  expect(resultsCta).toHaveTextContent("查看成績報表");
  fireEvent.click(resultsCta);
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it("keeps the exam settings on the prepare page, with no page of their own in the sidebar", async () => {
  state.contest = { ...contest, status: "draft" };
  start(root + "/publish");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  expect(within(sidebar).queryByRole("link", { name: "考試設定" })).toBeNull();
});

it("keeps the teacher on the step and says so in a toast when leaving fails to save", async () => {
  leave.flush = () => Promise.reject(new Error("無法儲存變更"));
  start(root + "/compose");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  fireEvent.click(within(sidebar).getByRole("link", { name: /^監考/ }));
  await waitFor(() => expect(leave.showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", title: "無法儲存變更" })));
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("opens Xiaomi from the exam sidebar only after the editor saves, retaining the classroom and exam", async () => {
  let finishSave!: () => void;
  const saving = new Promise<void>((resolve) => { finishSave = resolve; });
  const failure = new Error("無法儲存變更");
  const flush = vi.fn<() => Promise<void>>().mockRejectedValueOnce(failure).mockReturnValueOnce(saving);
  leave.flush = flush;
  start(root + "/compose", { agentAllowed: true });
  const editor = await screen.findByLabelText("Question editor");
  const sidebar = within(await screen.findByRole("navigation", { name: "考試入口" }));
  const link = await sidebar.findByRole("link", { name: "小米工作台" });
  const destination = "/agent?workbench=exam&classroom=c&exam=" + contest.id;
  expect(link).toHaveAttribute("href", destination);

  fireEvent.click(link);
  await waitFor(() => expect(leave.showToast).toHaveBeenCalledWith(expect.objectContaining({
    kind: "error", title: failure.message,
  })));
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(editor).toBeVisible();

  fireEvent.click(link);
  await waitFor(() => expect(flush).toHaveBeenCalledTimes(2));
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  finishSave();
  expect(await screen.findByText("Agent workspace")).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(destination);
});

it("keeps the seating entries under preparation and proctoring only when enabled", async () => {
  const rerender = start(root + "/publish");
  const sidebar = within(await screen.findByRole("navigation", { name: "考試入口" }));
  expect(sidebar.queryByRole("link", { name: "座位表" })).toBeNull();
  state.contest.seatingEnabled = true;
  state.locked = true;
  rerender();
  expect(sidebar.getByRole("link", { name: "座位表" })).toHaveAttribute("href", root + "/publish?view=seating");
  const monitor = sidebar.getByRole("link", { name: "監考" });
  expect(monitor).toHaveAccessibleDescription("2 人考試中");
  fireEvent.click(monitor);
  await screen.findByText("Monitoring");
  expect(sidebar.getByRole("link", { name: "座位表" })).toHaveAttribute("href", root + "/proctor?view=seating");
});

const pressSearch = (target: Element | Window = window, keys = { metaKey: true }) => fireEvent.keyDown(target, { key: "k", ...keys });

it.each([{ metaKey: true }, { ctrlKey: true }])("finds a student from the keyboard and opens them over the current step (%o)", async (keys) => {
  start(root + "/proctor");
  await screen.findByText("Monitoring");
  expect(fireEvent.keyDown(window, { key: "k", ...keys })).toBe(false);
  const input = await screen.findByRole("combobox", { name: "搜尋姓名、帳號或 Email" });
  fireEvent.change(input, { target: { value: "學生2" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(await screen.findByRole("dialog", { name: "Student 2" })).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(root + "/proctor?student=2");
  expect(screen.queryByRole("combobox")).toBeNull();
});

it("opens the student search from the sidebar", async () => {
  start(root + "/results");
  const sidebar = await screen.findByRole("navigation", { name: "考試入口" });
  fireEvent.click(within(sidebar).getByRole("button", { name: "搜尋學生" }));
  expect(await screen.findByRole("combobox")).toBeVisible();
});

it("searches from a guarded editor without counting as an edit", async () => {
  start(root + "/compose");
  pressSearch(await screen.findByLabelText("Question editor"));
  expect(await screen.findByRole("combobox")).toBeVisible();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("leaves an open confirmation alone", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  attemptEdit("Question editor");
  pressSearch(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "取消" }));
  expect(screen.queryByRole("combobox")).toBeNull();
});

it("asks for the roster again when the first load failed", async () => {
  state.rosterAvailable = false;
  state.rosterStale = true;
  start(root + "/proctor");
  await screen.findByText("Monitoring");
  pressSearch();
  await screen.findByRole("combobox");
  expect(retryRoster).toHaveBeenCalledTimes(1);
});
