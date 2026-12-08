import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ExamWorkspaceScreen from "./ExamWorkspaceScreen";

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return { useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }) };
});

const root = "/classrooms/c/contest/e/admin";
const contest = {
  id: "e", name: "期末考", contestType: "paper_exam", status: "published",
  startTime: "2020-01-01", endTime: "2090-01-01", resultsPublished: false,
  currentUserRole: "owner", permissions: { canEditContest: false },
};
const state = { contest: { ...contest }, initialLoading: false, rosterAvailable: true, rosterStale: false, started: 2 };
const retryRoster = vi.fn();
vi.mock("./steps/ComposeStep", () => ({ default: () => <><button data-navigation>Next question</button><input aria-label="Question editor" /></> }));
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
vi.mock("./steps/GradeStep", () => ({ default: () => null }));
vi.mock("./steps/ResultsStep", () => ({ default: () => null }));
vi.mock("./steps/overview/OverviewStep", () => ({ default: () => <p>Exam overview</p> }));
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
    ContestProvider: Provider, ContestAdminProvider: Provider, AdminPanelRefreshProvider: Provider,
    useContest: () => ({ contest: state.contest }),
    useContestAdmin: () => ({ participants: Array.from({ length: state.started }, () => ({ examStatus: "in_progress" })), participantsStale: state.rosterStale, initialLoading: state.initialLoading, participantsLoaded: state.rosterAvailable, refreshParticipants: retryRoster }),
  };
});
vi.mock("@/features/contest/hooks/useAdminParticipantsPolling", () => ({ useAdminParticipantsPolling: () => {} }));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherBrand: () => null, TeacherClassroomSwitcher: () => null, TeacherWorkspaceActions: () => null,
  TeacherWorkspaceFrame: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: async () => ({ id: "c", name: "班級", contests: [{ contestId: "e", contestName: "期末考" }] }),
}));
vi.mock("@/shared/contexts/PageContextProvider", () => ({ usePublishPageContext: () => {} }));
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
function start(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Location />
        <Routes>
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/:step?" element={<ExamWorkspaceScreen />} />
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/students/:studentId?" element={<ExamWorkspaceScreen section="students" />} />
          <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>Exam home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(tree());
  return () => result.rerender(tree());
}
beforeEach(() => { state.contest = { ...contest }; state.initialLoading = false; state.rosterAvailable = true; state.rosterStale = false; state.started = 2; retryRoster.mockClear(); summary.mockReset(); appealState.appeals = []; appealState.refreshKeys = []; });

it("opens the exam's overview at its root without the step tabs", async () => {
  start(root);
  expect(await screen.findByText("Exam overview")).toBeVisible();
  expect(screen.getByRole("link", { name: "總覽" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: "監考" })).toBeNull();
  expect(screen.getByTestId("location")).toHaveTextContent(root);
});

it("marks the open step in the step header alone and returns to the overview from it", async () => {
  start(root + "/proctor");
  expect(await screen.findByRole("link", { name: "監考" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: /發布/ })).toBeNull();
  expect(screen.getByRole("heading", { name: contest.name })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "總覽" }));
  expect(await screen.findByText("Exam overview")).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(root);
});

it("opens a student over the current step from the address", async () => {
  start(root + "/proctor?student=42");
  expect(await screen.findByRole("dialog", { name: "Student 42" })).toBeVisible();
  expect(screen.getByText("Monitoring")).toBeVisible();
  expect(screen.getByRole("link", { name: "監考" })).toHaveAttribute("aria-current", "page");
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

it("opens the overview for a legacy link with no matching step", async () => {
  start(root + "?panel=overview");
  expect(await screen.findByText("Exam overview")).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(root);
});

it.each([
  ["panel=grading", "/grade"],
  ["panel=ai-grading&ai_grading_question=q&ai_session_id=s", "/grade?ai_session_id=s&grading_question=q"],
  ["panel=clarifications", "/proctor?tab=clarifications"],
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
  fireEvent.click(await screen.findByRole("link", { name: "準備" }));
  expect(await screen.findByLabelText("Schedule editor")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "前往考卷編輯" }));
  expect(await screen.findByLabelText("Question editor")).toBeVisible();
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  ["/compose", "Question editor"], ["/publish", "Schedule editor"],
  ["?panel=problem_editor", "Question editor"], ["?panel=settings", "Schedule editor"],
])("asks on the first edit after direct or legacy entry %s", async (entry, label) => {
  start(root + entry);
  expect(await screen.findByLabelText(label)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(attemptEdit(label)).toBe(false);
  expect(await screen.findByRole("dialog")).toHaveTextContent("已有 2 位學生作答");
  fireEvent.click(screen.getByRole("button", { name: "繼續修改" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByLabelText(label)).toHaveFocus();
  expect(attemptEdit(label)).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps showing the step when the teacher cancels and asks again on the next edit", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  attemptEdit("Question editor");
  fireEvent.click(await screen.findByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByTestId("location").textContent).toBe(root + "/compose");
  expect(screen.getByLabelText("Question editor")).toBeVisible();
  expect(fireEvent.keyDown(screen.getByLabelText("Question editor"), { key: "a" })).toBe(false);
  expect(await screen.findByRole("dialog")).toBeVisible();
});

it("lets the teacher navigate and move focus without asking", async () => {
  start(root + "/compose");
  await screen.findByLabelText("Question editor");
  expect(fireEvent.pointerDown(screen.getByRole("button", { name: "Next question" }))).toBe(true);
  expect(fireEvent.keyDown(screen.getByLabelText("Question editor"), { key: "Tab" })).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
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
  fireEvent.click(screen.getByRole("link", { name: /返回準備頁/ }));
  await screen.findByLabelText("Schedule editor");
  attemptEdit("Schedule editor");
  expect(await screen.findByRole("dialog")).toBeVisible();
});

it("offers a roster retry on edit when the roster is unknown and asks once it loads", async () => {
  state.rosterAvailable = false;
  const refresh = start(root + "/publish");
  expect(await screen.findByLabelText("Schedule editor")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  attemptEdit("Schedule editor");
  expect(await screen.findByRole("alert")).toHaveTextContent("無法載入考生名單");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重試" }));
  expect(retryRoster).toHaveBeenCalledOnce();
  state.rosterAvailable = true;
  state.started = 3;
  refresh();
  expect(await screen.findByRole("dialog")).toHaveTextContent("已有 3 位學生作答");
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
  expect(screen.queryByRole("dialog")).toBeNull();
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
  expect(screen.queryByRole("dialog")).toBeNull();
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
  await screen.findByRole("heading", { name: contest.name });
  fireEvent.focus(window);
  await waitFor(() => expect(appealState.refreshKeys.at(-1)).toBe(1));
});

it("leaves the appeal count off before results are released", async () => {
  state.contest = { ...contest, endTime: "2020-01-02" };
  summary.mockResolvedValue({ questions: [] });
  appealState.appeals = [{ id: 1, status: "open", waiting_for: "staff" }];
  start(root + "/grade");
  await screen.findByRole("heading", { name: contest.name });
  expect(screen.queryByText(/申訴/)).toBeNull();
});

describe("moving between the overview and a step", () => {
  const startViewTransition = vi.fn((update: () => void | Promise<void>) => {
    void update();
    return { finished: Promise.resolve(), ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: () => {} };
  });
  beforeEach(() => {
    startViewTransition.mockClear();
    Object.defineProperty(document, "startViewTransition", { configurable: true, value: startViewTransition });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("carries the step header back into the overview", async () => {
    start(root + "/results");
    fireEvent.click(await screen.findByRole("link", { name: "總覽" }));
    expect(await screen.findByText("Exam overview")).toBeVisible();
    expect(startViewTransition).toHaveBeenCalledOnce();
  });

  it("lets the browser take the new snapshot only once the overview is on screen", async () => {
    let drawn: boolean | undefined;
    startViewTransition.mockImplementationOnce((update) => {
      void Promise.resolve(update()).then(() => { drawn = screen.queryByText("Exam overview") !== null; });
      return { finished: Promise.resolve(), ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: () => {} };
    });
    start(root + "/results");
    fireEvent.click(await screen.findByRole("link", { name: "總覽" }));
    await waitFor(() => expect(drawn).toBe(true));
  });

  it("only moves the filled tab between steps", async () => {
    start(root + "/results");
    fireEvent.click(await screen.findByRole("link", { name: "監考" }));
    expect(await screen.findByText("Monitoring")).toBeVisible();
    expect(startViewTransition).not.toHaveBeenCalled();
  });
});

it("shows the exam preview action on the top bar and opens /exam-preview in a new tab", async () => {
  const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  try {
    start(root + "/publish");
    const previewLink = await screen.findByRole("link", { name: "考試預覽" });
    expect(previewLink).toHaveAttribute("href", "/classrooms/c/contest/e/exam-preview");
    fireEvent.click(previewLink);
    expect(openSpy).toHaveBeenCalledWith("/classrooms/c/contest/e/exam-preview", "_blank", "noopener");
  } finally {
    openSpy.mockRestore();
  }
});

it("shows the export action on the top bar and opens ContestExportDialog on click", async () => {
  start(root + "/publish");
  const exportBtn = await screen.findByRole("button", { name: "匯出檔案" });
  fireEvent.click(exportBtn);
  const dialog = await screen.findByRole("dialog", { name: "匯出檔案" });
  expect(dialog).toBeVisible();
  expect(dialog).toHaveAttribute("data-contest-id", "e");
});
