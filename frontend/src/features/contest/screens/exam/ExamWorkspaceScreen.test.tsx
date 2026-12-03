import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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
const state = { contest: { ...contest }, initialLoading: false };
const summary = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({ getExamDashboardSummary: summary }));
vi.mock("@/features/contest/contexts", () => {
  const Provider = ({ children }: { children: ReactNode }) => children;
  return {
    ContestProvider: Provider, ContestAdminProvider: Provider, AdminPanelRefreshProvider: Provider,
    useContest: () => ({ contest: state.contest }),
    useContestAdmin: () => ({ participants: [{ examStatus: "in_progress" }, { examStatus: "submitted" }, { examStatus: "not_started" }], initialLoading: state.initialLoading }),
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
  return <output data-testid="location">{pathname}{search}</output>;
}
function start(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Location />
        <Routes>
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/:step?" element={<ExamWorkspaceScreen />} />
          <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>Exam home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => { state.contest = { ...contest }; state.initialLoading = false; summary.mockReset(); });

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
