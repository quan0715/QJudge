import { useEffect } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail, ScoreboardData } from "@/core/entities/contest.entity";
import type { GradingAnswerRow, QuestionProgress } from "../../settings/grading/gradingTypes";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import ResultsStep from "./ResultsStep";

const mocks = vi.hoisted(() => ({
  updateContest: vi.fn(),
  exportContestResults: vi.fn(),
  getContestStandings: vi.fn(),
  refreshContest: vi.fn(),
  refreshAllAdminData: vi.fn(),
  appeals: [] as Array<{ id: number; student_id: number; status: string; waiting_for: string; created_at: string }>,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/infrastructure/api/repositories", () => ({ updateContest: mocks.updateContest }));
vi.mock("@/infrastructure/api/repositories/contestExports.repository", () => ({ exportContestResults: mocks.exportContestResults }));
vi.mock("@/infrastructure/api/repositories/contest.repository", () => ({ getContestStandings: mocks.getContestStandings }));
vi.mock("../../../contexts", () => ({
  useContest: () => ({ refreshContest: mocks.refreshContest }),
  useContestAdmin: () => ({ participants: [{ userId: "7", username: "s7", displayName: "學生 7", score: 3, joinedAt: "", examStatus: "submitted", violationCount: 0 }], refreshAllAdminData: mocks.refreshAllAdminData }),
}));
vi.mock("../../../components/admin/statistics/useContestResultDashboard", () => ({
  useContestResultDashboard: () => ({
    loading: false,
    error: null,
    data: {
      contest: { participantCount: 62 },
      summary: { averageScore: 62.06, medianScore: 64, maxTotalScore: 100 },
      scoreDistribution: [{ rangeLabel: "0-9%", count: 1 }, { rangeLabel: "90-100%", count: 1 }],
      questions: [],
      details: {},
    },
  }),
}));

const question: QuestionProgress = {
  questionId: "q1", questionIndex: 1, questionLabel: "1", questionType: "essay", prompt: "Explain", maxScore: 4,
  totalAnswers: 1, gradedCount: 1, progressPercent: 100, isObjective: false,
};
const answer = {
  id: "a1", studentId: "7", studentUsername: "s7", studentDisplayName: "學生 7", questionId: "q1", questionIndex: 1,
  questionPrompt: "Explain", questionType: "essay", questionOptions: [], maxScore: 4, answerContent: { text: "yes" },
  score: 3, feedback: "", gradedBy: null, gradedAt: null, isAutoGraded: false, correctAnswer: null,
} as GradingAnswerRow;
vi.mock("../../settings/grading", () => ({
  useGradingData: () => ({
    loading: false,
    questionProgress: [question],
    students: [{ studentId: "7", username: "s7", displayName: "學生 7" }],
    answersByQuestion: new Map([["q1", [answer]]]),
  }),
}));
vi.mock("../../../hooks/useGradeAppeals", () => ({
  useGradeAppeals: (_contestId: string, enabled: boolean) => ({ appeals: enabled ? mocks.appeals : [] }),
}));

const board: ScoreboardData = {
  contestId: "exam", contestName: "Lab",
  problems: [{ id: "p1", label: "A", problemId: "x", title: "A + B", order: 0, score: 50 }],
  rows: [{ userId: "u1", displayName: "學生 1", solvedCount: 1, totalScore: 50, penalty: 0, rank: 1,
    problems: { p1: { status: "AC", tries: 1, time: null, pending: false, score: 50 } } }],
};

let actionHost: HTMLDivElement;
const openStudent = vi.fn();
const probe: { location: ReturnType<typeof useLocation> | null } = { location: null };
function LocationProbe() {
  const current = useLocation();
  useEffect(() => {
    probe.location = current;
  });
  return null;
}

function renderStep(contestType: "paper_exam" | "coding", contest: Partial<ContestDetail> = {}, url = "/classrooms/1/contest/exam/admin/results") {
  const exam = { id: "exam", name: "期中考", contestType, resultsPublished: true, startTime: "", endTime: "", ...contest } as ContestDetail;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <ExamWorkspaceSlots.Provider value={{ actionHost, registerBeforeLeave: () => () => {}, requestStep: vi.fn(), openStudent }}>
          <Routes>
            <Route path="/classrooms/:classroomId/contest/:contestId/admin/*" element={<><ResultsStep contestId="exam" contest={exam} /><LocationProbe /></>} />
          </Routes>
        </ExamWorkspaceSlots.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  actionHost = document.body.appendChild(document.createElement("div"));
  mocks.getContestStandings.mockResolvedValue(board);
  mocks.updateContest.mockResolvedValue({});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  actionHost.remove();
  vi.clearAllMocks();
});

it("leads with the average beside the score distribution", () => {
  renderStep("paper_exam");
  const hero = screen.getByRole("region", { name: "examWorkspace.results.heroTitle" });
  expect(hero).toHaveAttribute("data-entry", "results");
  expect(within(hero).getByText("62.06")).toBeVisible();
  expect(within(hero).getByText("/ 100")).toBeVisible();
  expect(within(hero).getByText("examWorkspace.results.statusPublished")).toBeVisible();
  const distribution = screen.getByRole("region", { name: "examWorkspace.results.distribution" });
  expect(within(distribution).getAllByRole("listitem")).toHaveLength(2);
  expect(screen.queryByText("examWorkspace.results.passRate")).toBeNull();
  expect(document.getElementById("results-question-q1")).not.toBeNull();
  expect(screen.queryByText("期中考")).toBeNull();
});

it("releases from the foot of the lead block without rendering a duplicate export button", () => {
  renderStep("paper_exam");
  const hero = screen.getByRole("region", { name: "examWorkspace.results.heroTitle" });
  expect(within(hero).getByRole("button", { name: "examWorkspace.results.retract" })).toBeVisible();
  expect(within(actionHost).queryByRole("button", { name: "examWorkspace.results.retract" })).toBeNull();
  expect(within(actionHost).queryByRole("button", { name: "examWorkspace.results.export" })).toBeNull();
});

it("builds the coding overview from the scoreboard", async () => {
  renderStep("coding");
  expect(await screen.findByText("A + B")).toBeVisible();
  expect(mocks.getContestStandings).toHaveBeenCalledWith("exam");
});

it("confirms before releasing results", async () => {
  renderStep("paper_exam", { resultsPublished: false });
  fireEvent.click(within(screen.getByRole("region", { name: "examWorkspace.results.heroTitle" })).getByRole("button", { name: "examWorkspace.results.release" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "examWorkspace.results.release" }));
  await waitFor(() => expect(mocks.updateContest).toHaveBeenCalledWith("exam", { resultsPublished: true }));
});

it("switches views through the URL without leaving the page", async () => {
  renderStep("paper_exam");
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.results.viewHeat" }));
  expect(screen.getByRole("button", { name: "examWorkspace.results.viewHeat" })).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(probe.location?.search).toBe("?view=heat"));
  expect(screen.getByRole("table")).toBeVisible();
});

it("opens the heatmap for an old standings link", async () => {
  renderStep("coding", {}, "/classrooms/1/contest/exam/admin/results?tab=standings");
  expect(screen.getByRole("button", { name: "examWorkspace.results.viewHeat" })).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByText("examWorkspace.results.legendPending")).toBeVisible();
});

it("offers only the question overview and the heatmap", () => {
  renderStep("paper_exam");
  const modes = within(screen.getByRole("group", { name: "examWorkspace.results.views" })).getAllByRole("button");
  expect(modes.map((mode) => mode.textContent)).toEqual(["examWorkspace.results.viewOverview", "examWorkspace.results.viewHeat"]);
});

it("opens the heatmap for an old table link", () => {
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=table");
  expect(screen.getByRole("button", { name: "examWorkspace.results.viewHeat" })).toHaveAttribute("aria-pressed", "true");
});

it("marks a student whose appeal waits for the teacher in the heatmap", () => {
  mocks.appeals = [{ id: 1, student_id: 7, status: "open", waiting_for: "staff", created_at: "2026-11-01T00:00:00Z" }];
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=heat");
  const row = screen.getByRole("button", { name: "學生 7" }).closest("tr")!;
  expect(within(row).getByLabelText("examWorkspace.results.appealMark")).toBeVisible();
  mocks.appeals = [];
});

it("returns to the overview when a header is clicked in the heatmap", async () => {
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=heat");
  fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: /^01/ }));
  await waitFor(() => expect(probe.location?.search).toBe(""));
  expect(document.getElementById("results-question-q1")).not.toBeNull();
});

it("opens a paper student from the heatmap, in the heatmap's order", () => {
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=heat");
  fireEvent.click(screen.getByRole("button", { name: "學生 7" }));
  expect(openStudent).toHaveBeenCalledWith("7", ["7"]);
});

it("marks the heatmap row of the student open in the drawer", () => {
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=heat&student=7");
  expect(screen.getByRole("button", { name: "學生 7" }).closest("tr")).toHaveAttribute("aria-selected", "true");
});

it("opens a coding student from the heatmap", async () => {
  renderStep("coding", {}, "/classrooms/1/contest/exam/admin/results?view=heat");
  fireEvent.click(await screen.findByRole("button", { name: "學生 1" }));
  expect(openStudent).toHaveBeenCalledWith("u1", ["u1"]);
});

it("scrolls to the question once the overview has rendered", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(0);
    return 0;
  });
  renderStep("paper_exam", {}, "/classrooms/1/contest/exam/admin/results?view=heat");
  fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: /^01/ }));
  await waitFor(() => expect(scroll).toHaveBeenCalled());
  expect(scroll.mock.contexts[0]).toHaveProperty("id", "results-question-q1");
  frame.mockRestore();
});
