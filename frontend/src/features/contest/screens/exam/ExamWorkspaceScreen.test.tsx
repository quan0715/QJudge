import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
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
vi.mock("./steps/ComposeStep", () => ({ default: () => <input aria-label="Question editor" /> }));
vi.mock("./steps/PublishStep", () => ({ default: () => <input aria-label="Schedule editor" /> }));
vi.mock("./steps/ProctorStep", () => ({ default: () => <p>Monitoring</p> }));
vi.mock("./steps/GradeStep", () => ({ default: () => null }));
vi.mock("./steps/ResultsStep", () => ({ default: () => null }));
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
  TeacherClassroomSwitcher: () => null, TeacherWorkspaceActions: () => null,
  TeacherWorkspaceFrame: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: async () => ({ id: "c", name: "班級", contests: [{ contestId: "e", contestName: "期末考" }] }),
}));
vi.mock("@/shared/contexts/PageContextProvider", () => ({ usePublishPageContext: () => {} }));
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
          <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>Exam home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(tree());
  return () => result.rerender(tree());
}
beforeEach(() => { state.contest = { ...contest }; state.initialLoading = false; state.rosterAvailable = true; state.rosterStale = false; state.started = 2; retryRoster.mockClear(); summary.mockReset(); });

it("opens proctoring for an active exam and marks its link current", async () => {
  start(root);
  expect(await screen.findByRole("link", { name: "監考" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByTestId("location")).toHaveTextContent(root + "/proctor");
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

it("waits for the paper grading summary before selecting the default step", async () => {
  state.contest.endTime = "2020-01-02";
  let resolve!: (value: object) => void;
  summary.mockReturnValue(new Promise((done) => { resolve = done; }));
  start(root);
  await waitFor(() => expect(summary).toHaveBeenCalledWith("e"));
  expect(screen.getByTestId("location").textContent).toBe(root);
  resolve({ questions: [] });
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/results"));
});

it("keeps the current step on cancel and enters compose only on confirmation", async () => {
  start(root + "/proctor");
  const link = await screen.findByRole("link", { name: "出題" });
  fireEvent.click(link);
  expect(await screen.findByRole("dialog")).toHaveTextContent("2");
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(screen.getByTestId("location").textContent).toBe(root + "/proctor");
  fireEvent.click(link);
  fireEvent.click(screen.getByRole("button", { name: "繼續修改" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/compose"));
});

it.each([
  ["/compose", "Question editor"], ["/publish", "Schedule editor"],
  ["?panel=problem_editor", "Question editor"], ["?panel=settings", "Schedule editor"],
])("asks before mounting the editor on direct or legacy entry %s", async (entry, editor) => {
  start(root + entry);
  expect(await screen.findByRole("dialog")).toHaveTextContent("已有 2 位學生作答");
  expect(screen.queryByLabelText(editor)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "繼續修改" }));
  expect(await screen.findByLabelText(editor)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("rechecks browser history entry and cancels to a safe step", async () => {
  start(root + "/proctor");
  fireEvent.click(await screen.findByRole("link", { name: "出題" }));
  fireEvent.click(await screen.findByRole("button", { name: "繼續修改" }));
  expect(await screen.findByLabelText("Question editor")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "監考" }));
  await screen.findByText("Monitoring");
  fireEvent.click(screen.getByRole("button", { name: "Browser back" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("2");
  expect(screen.queryByLabelText("Question editor")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(root + "/proctor"));
});

it("offers retry without mounting an edit step when the first roster request failed", async () => {
  state.rosterAvailable = false;
  start(root + "/publish");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByLabelText("Schedule editor")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重試" }));
  expect(retryRoster).toHaveBeenCalledOnce();
});

it.each([0, 2])("requires a fresh roster for a new edit when the previous snapshot counted %i", async (count) => {
  state.started = count;
  const refresh = start(root + "/proctor");
  await screen.findByText("Monitoring");
  state.rosterStale = true;
  refresh();
  fireEvent.click(screen.getByRole("link", { name: "出題" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("無法載入考生名單");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByLabelText("Question editor")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重試" }));
  expect(retryRoster).toHaveBeenCalledOnce();
  state.rosterStale = false;
  state.started = 3;
  refresh();
  expect(await screen.findByRole("dialog")).toHaveTextContent("已有 3 位學生作答");
});

it("retains the current edit draft after a failed background refresh but protects the next editor", async () => {
  state.started = 0;
  const refresh = start(root + "/compose");
  const editor = await screen.findByLabelText("Question editor");
  fireEvent.change(editor, { target: { value: "Unsaved draft" } });
  state.rosterStale = true;
  refresh();
  expect(screen.getByLabelText("Question editor")).toHaveValue("Unsaved draft");
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "發布" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByLabelText("Schedule editor")).toBeNull();
});

it.each([
  ["a draft", { status: "draft" }],
  ["an exam that has not started", { startTime: "2089-01-01" }],
])("opens the editor for %s even when the roster failed to load", async (_label, patch) => {
  state.contest = { ...contest, ...patch };
  state.rosterAvailable = false;
  start(root + "/compose");
  expect(await screen.findByLabelText("Question editor")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});
