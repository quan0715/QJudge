import { useEffect } from "react";
import { fireEvent, render, screen, waitFor, within, cleanup } from "@testing-library/react";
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

const R = "/classrooms/1/contest/exam/admin/results";
const region = (name: string) => screen.getByRole("region", { name });

it("leads the question view with the class average too, and has no view switch in the header", () => {
  renderStep("paper_exam");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("62")).toBeVisible();
  expect(screen.queryByRole("region", { name: "examWorkspace.results.averageRate" })).not.toBeInTheDocument();
  expect(within(actionHost).queryByRole("group", { name: "examWorkspace.results.views" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^01 Explain/ })).toHaveAttribute("data-tone", "ramp");
});

it("names the hardest question beside the average and marks the question view as open", () => {
  renderStep("paper_exam");
  const hardest = within(region("examWorkspace.results.classAverage")).getByRole("button", { name: /hardestQuestion/ });
  expect(hardest).toHaveTextContent("examWorkspace.students.questionNumber");
  expect(hardest).toHaveTextContent("75%");
  expect(hardest).toHaveAttribute("aria-pressed", "true");
});

it("opens the student list from the count below the line, and the questions from the hardest one", async () => {
  renderStep("paper_exam");
  const hero = region("examWorkspace.results.classAverage");
  const below = within(hero).getByRole("button", { name: /belowLine/ });
  expect(below).toHaveTextContent("1");
  fireEvent.click(below);
  await waitFor(() => expect(probe.location?.search).toBe("?view=students"));
  expect(screen.getByRole("button", { name: "學生 7" }).closest("li")).toBeInTheDocument();
  fireEvent.click(within(region("examWorkspace.results.classAverage")).getByRole("button", { name: /hardestQuestion/ }));
  await waitFor(() => expect(probe.location?.search).toBe(""));
});

it("counts appeals waiting for a reply only when there are some, and opens grading from it", async () => {
  renderStep("paper_exam");
  expect(screen.queryByRole("button", { name: /appealsWaiting/ })).not.toBeInTheDocument();
  cleanup();
  actionHost = document.body.appendChild(document.createElement("div"));
  mocks.appeals = [{ id: 1, student_id: 7, status: "open", waiting_for: "staff", created_at: "2026-11-01T00:00:00Z" }];
  renderStep("paper_exam");
  fireEvent.click(screen.getByRole("button", { name: /appealsWaiting/ }));
  await waitFor(() => expect(probe.location?.pathname).toBe("/classrooms/1/contest/exam/admin/grade"));
  mocks.appeals = [];
});

it("keeps retracting behind the published status", async () => {
  renderStep("paper_exam");
  expect(within(actionHost).queryByRole("button", { name: "examWorkspace.results.retract" })).not.toBeInTheDocument();
  const status = within(actionHost).getByRole("button", { name: /statusPublished/ });
  expect(status).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(status);
  expect(status).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(status, { key: "Escape" });
  expect(status).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(status);
  fireEvent.click(within(actionHost).getByRole("button", { name: "examWorkspace.results.retract" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "examWorkspace.results.retract" }));
  await waitFor(() => expect(mocks.updateContest).toHaveBeenCalledWith("exam", { resultsPublished: false }));
});

it("leads the student view with the class average", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("62")).toBeVisible();
  expect(within(hero).getByText(".06")).toBeVisible();
  expect(within(hero).getByText("/ 100")).toBeVisible();
  expect(within(hero).getByRole("button", { name: /學生 7/ })).toBeInTheDocument();
});

it("shows the release status and releases from the header after confirming", async () => {
  renderStep("paper_exam", { resultsPublished: false });
  expect(within(actionHost).getByText("examWorkspace.results.statusUnpublished")).toBeVisible();
  expect(within(actionHost).queryByRole("button", { name: /statusUnpublished/ })).not.toBeInTheDocument();
  fireEvent.click(within(actionHost).getByRole("button", { name: "examWorkspace.results.release" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "examWorkspace.results.release" }));
  await waitFor(() => expect(mocks.updateContest).toHaveBeenCalledWith("exam", { resultsPublished: true }));
});

it.each(["?mode=table", "?tab=standings", "?view=heat", "?view=table", "?grading_view=matrix", "?view=students&layout=table"])(
  "opens the results table on its own for %s", (query) => {
    renderStep("paper_exam", {}, R + query);
    expect(screen.getByRole("table")).toBeVisible();
    expect(screen.queryByRole("region", { name: "examWorkspace.results.classAverage" })).not.toBeInTheDocument();
    expect(within(actionHost).queryByRole("group", { name: "examWorkspace.results.views" })).not.toBeInTheDocument();
    expect(within(actionHost).getByRole("button", { name: /statusPublished/ })).toBeVisible();
  });

it("lists students with no layout choice, the old tile link included", () => {
  renderStep("paper_exam", {}, R + "?view=students&layout=tiles");
  expect(within(actionHost).queryByRole("group", { name: "examWorkspace.results.layouts" })).not.toBeInTheDocument();
  expect(document.querySelector("[data-list-head]")).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("shows a student's username beside the display name", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const row = screen.getByRole("button", { name: "學生 7" }).closest("li")!;
  expect(within(row).getByText("s7")).toBeInTheDocument();
});

it("opens the question tiles for the old overview link", () => {
  renderStep("paper_exam", {}, R + "?view=overview");
  expect(screen.getByRole("button", { name: /hardestQuestion/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /^01 Explain/ })).toBeVisible();
});

it("keeps the table row of the student open in the drawer for an old heat link", () => {
  renderStep("paper_exam", {}, R + "?view=heat&student=7");
  expect(screen.getByRole("button", { name: "學生 7" }).closest("tr")).toHaveAttribute("aria-selected", "true");
});

it("opens one question's detail from a tile and from a table header", () => {
  renderStep("paper_exam");
  fireEvent.click(screen.getByRole("button", { name: /^01 Explain/ }));
  expect(within(screen.getByRole("dialog")).getByText("examWorkspace.results.distributionTitle")).toBeVisible();
});

it("opens the question detail from a table header", () => {
  renderStep("paper_exam", {}, R + "?mode=table");
  fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: /^01/ }));
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("opens a student in the order on screen", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  fireEvent.click(screen.getByRole("button", { name: "學生 7" }));
  expect(openStudent).toHaveBeenCalledWith("7", ["7"]);
});

it("marks a student whose appeal waits for the teacher", () => {
  mocks.appeals = [{ id: 1, student_id: 7, status: "open", waiting_for: "staff", created_at: "2026-11-01T00:00:00Z" }];
  renderStep("paper_exam", {}, R + "?view=students");
  const row = screen.getByRole("button", { name: "學生 7" }).closest("li")!;
  expect(within(row).getByText("examWorkspace.results.appealMark")).toBeInTheDocument();
  mocks.appeals = [];
});

it("opens one answer for grading from the student list", async () => {
  renderStep("paper_exam", {}, R + "?view=students");
  fireEvent.click(screen.getByRole("button", { name: /^01 3 \/ 4/ }));
  await waitFor(() => expect(probe.location?.pathname).toBe("/classrooms/1/contest/exam/admin/grade"));
});

it("builds the coding results from the scoreboard", async () => {
  renderStep("coding", {}, R + "?view=students");
  expect(await screen.findByRole("button", { name: "學生 1" })).toBeVisible();
  expect(mocks.getContestStandings).toHaveBeenCalledWith("exam");
  fireEvent.click(screen.getByRole("button", { name: "學生 1" }));
  expect(openStudent).toHaveBeenCalledWith("u1", ["u1"]);
});

it("charts every question as a bar", async () => {
  renderStep("paper_exam");
  expect(await screen.findByRole("figure", { name: "examWorkspace.results.questionOutcomes" })).toBeInTheDocument();
});

it("counts the students in each grade band beside the legend", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("examWorkspace.results.gradeLow").closest("li")).toHaveTextContent("1 examWorkspace.results.peopleUnit");
  expect(within(hero).getByText("examWorkspace.results.gradeHigh").closest("li")).toHaveTextContent("0 examWorkspace.results.peopleUnit");
});
