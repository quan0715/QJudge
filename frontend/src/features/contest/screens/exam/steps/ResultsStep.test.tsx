import { useEffect } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail, ScoreboardData } from "@/core/entities/contest.entity";
import type { GradingAnswerRow, QuestionProgress } from "../../settings/grading/gradingTypes";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import ResultsStep from "./ResultsStep";

// Keep the real workbench redirect, without mounting the authenticated grading data layer.
vi.mock("../../settings/ContestGradingWorkbenchScreen", () => ({ default: () => null }));

const mocks = vi.hoisted(() => ({
  updateContest: vi.fn(),
  exportContestResults: vi.fn(),
  getContestStandings: vi.fn(),
  refreshContest: vi.fn(),
  refreshAdminData: vi.fn(),
  gradingLoading: false,
  answerScore: 3 as number | null,
  appeals: [] as Array<{ id: number; student_id: number; status: string; waiting_for: string; created_at: string }>,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));
vi.mock("@/infrastructure/api/repositories", () => ({ updateContest: mocks.updateContest }));
vi.mock("@/infrastructure/api/repositories/contestExports.repository", () => ({ exportContestResults: mocks.exportContestResults }));
vi.mock("@/infrastructure/api/repositories/contest.repository", () => ({ getContestStandings: mocks.getContestStandings }));
vi.mock("../../../contexts", () => ({
  useContest: () => ({ refreshContest: mocks.refreshContest }),
  useContestAdmin: () => ({ participants: [{ userId: "7", username: "s7", displayName: "學生 7", score: 3, joinedAt: "", examStatus: "submitted", violationCount: 0 }], refreshAdminData: mocks.refreshAdminData }),
}));
vi.mock("../../../components/admin/statistics/useContestResultDashboard", () => ({
  useContestResultDashboard: () => ({
    loading: false,
    error: null,
    summary: { averageScore: 62.06, medianScore: 64, maxTotalScore: 100 },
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
    loading: mocks.gradingLoading,
    questionProgress: [question],
    students: [{ studentId: "7", username: "s7", displayName: "學生 7" }],
    answersByQuestion: new Map([["q1", [{ ...answer, score: mocks.answerScore }]]]),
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
  mocks.gradingLoading = false;
  mocks.answerScore = 3;
  actionHost.remove();
  vi.clearAllMocks();
});

const R = "/classrooms/1/contest/exam/admin/results";
const region = (name: string) => screen.getByRole("region", { name });

it("leads the question view with the class average too, and has no view switch in the header", () => {
  renderStep("paper_exam", {}, R + "?view=questions");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("62.06")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "examWorkspace.results.averageRate" })).not.toBeInTheDocument();
  expect(within(actionHost).queryByRole("group", { name: "examWorkspace.results.views" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^01 Explain/ })).toHaveAttribute("data-tone", "ramp");
});

it("opens released results on the students and switches to the questions from the names above the average", async () => {
  renderStep("paper_exam");
  const hero = region("examWorkspace.results.classAverage");
  const names = within(within(hero).getByRole("group", { name: "examWorkspace.results.views" })).getAllByRole("button");
  expect(names.map((button) => button.textContent)).toEqual(["examWorkspace.results.studentsDashboard", "examWorkspace.results.questionsDashboard", "domains.distribution"]);
  expect(names[0]).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "學生 7" }).closest("li")).toBeInTheDocument();
  fireEvent.click(names[1]);
  await waitFor(() => expect(probe.location?.search).toBe("?view=questions"));
  expect(screen.getByRole("button", { name: /^01 Explain/ })).toBeVisible();
  fireEvent.click(within(region("examWorkspace.results.classAverage")).getByRole("button", { name: "examWorkspace.results.studentsDashboard" }));
  await waitFor(() => expect(probe.location?.search).toBe(""));
});

it("keeps the median, highest and lowest under the average without the count below the line", () => {
  renderStep("paper_exam");
  const hero = region("examWorkspace.results.classAverage");
  for (const label of ["examWorkspace.results.median", "examWorkspace.results.highest", "examWorkspace.results.lowest"]) {
    expect(within(hero).getByText(label)).toBeInTheDocument();
  }
  expect(within(hero).queryByText(/examWorkspace.results.belowLine/)).not.toBeInTheDocument();
  expect(within(hero).getByText("64")).toBeInTheDocument();
});

it("keeps retracting behind the published status", async () => {
  renderStep("paper_exam");
  expect(within(actionHost).queryByRole("button", { name: "examWorkspace.results.retract" })).not.toBeInTheDocument();
  const status = within(actionHost).getByRole("button", { name: /statusPublished/ });
  expect(status).toHaveAttribute("aria-expanded", "false");
  fireEvent.keyDown(status, { key: "ArrowDown" });
  expect(status).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(status).toHaveFocus());
  expect(status).toHaveAttribute("aria-expanded", "false");
  fireEvent.keyDown(status, { key: "ArrowDown" });
  const item = await screen.findByRole("menuitem", { name: "examWorkspace.results.retract" });
  await waitFor(() => expect(item).toHaveFocus());
  fireEvent.keyDown(item, { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "examWorkspace.results.retract" }));
  await waitFor(() => expect(mocks.updateContest).toHaveBeenCalledWith("exam", { resultsPublished: false }));
});

it("leads the student view with the class average", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("62.06")).toBeInTheDocument();
  expect(within(hero).getByText("/ 100")).toBeVisible();
  expect(within(hero).getByRole("button", { name: /學生 7/ })).toBeInTheDocument();
});

it("shows the release status and releases from the header after confirming", async () => {
  renderStep("paper_exam", { resultsPublished: false });
  expect(within(actionHost).getByText("examWorkspace.results.statusUnpublished")).toBeVisible();
  expect(within(actionHost).queryByRole("button", { name: /statusUnpublished/ })).not.toBeInTheDocument();
  fireEvent.click(within(actionHost).getByRole("button", { name: "examWorkspace.results.release" }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "examWorkspace.results.release" }));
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
  expect(screen.getByRole("button", { name: "學生 7" }).closest("li")).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("shows one display name without a second account line", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const row = screen.getByRole("button", { name: "學生 7" }).closest("li")!;
  expect(within(row).getByText("學生 7")).toBeInTheDocument();
  expect(within(row).queryByText("s7")).toBeNull();
});

it("opens the student list for the old overview link", () => {
  renderStep("paper_exam", {}, R + "?view=overview");
  expect(screen.getByRole("button", { name: "examWorkspace.results.studentsDashboard" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "學生 7" }).closest("li")).toBeInTheDocument();
});

it("keeps the table row of the student open in the drawer for an old heat link", () => {
  renderStep("paper_exam", {}, R + "?view=heat&student=7");
  expect(screen.getByRole("button", { name: "學生 7" }).closest("tr")).toHaveAttribute("aria-selected", "true");
});

it("opens one question's detail from a tile and from a table header", () => {
  renderStep("paper_exam", {}, R + "?view=questions");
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

it("opens one answer in the results workbench from the student list", async () => {
  renderStep("paper_exam", {}, R + "?view=students");
  fireEvent.click(screen.getByRole("button", { name: /^01 3 \/ 4/ }));
  await waitFor(() => expect(probe.location?.search).toContain("mode=work"));
  expect(probe.location?.pathname).toBe("/classrooms/1/contest/exam/admin/results");
});

it("opens unreleased paper results with answers left to grade on the questions, whose tiles open the workbench", async () => {
  mocks.answerScore = null;
  renderStep("paper_exam", { resultsPublished: false });
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByRole("button", { name: "examWorkspace.results.questionsDashboard" })).toHaveAttribute("aria-pressed", "true");
  expect(within(hero).getByText("examWorkspace.results.leftToGrade")).toBeInTheDocument();
  const tile = screen.getByRole("button", { name: /^01 Explain/ });
  expect(within(tile).getByText("examWorkspace.grade.questionPending")).toBeInTheDocument();
  fireEvent.click(tile);
  await waitFor(() => {
    const query = new URLSearchParams(probe.location?.search);
    expect(query.get("mode")).toBe("work");
    expect(query.get("grading_question")).toBe("q1");
    expect(query.get("workbench_mode")).toBe("grade");
  });
});

it("shows no grading counts once every answer is graded", () => {
  renderStep("paper_exam", {}, R + "?view=questions");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).queryByText("examWorkspace.results.leftToGrade")).not.toBeInTheDocument();
  expect(screen.queryByText("examWorkspace.grade.questionPending")).not.toBeInTheDocument();
});

it("offers no release before the exam ends, only where it stands", () => {
  const hour = 3_600_000;
  renderStep("paper_exam", { resultsPublished: false, startTime: new Date(Date.now() + hour).toISOString(), endTime: new Date(Date.now() + 2 * hour).toISOString() });
  expect(screen.queryByRole("button", { name: "examWorkspace.results.release" })).not.toBeInTheDocument();
  expect(within(actionHost).getByText("examWorkspace.results.statusNotStarted")).toBeInTheDocument();
  // The figures wait, saying when they will come.
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("examWorkspace.results.emptyBefore")).toBeInTheDocument();
});

it("says the exam is running instead of offering a release", () => {
  const hour = 3_600_000;
  renderStep("paper_exam", { resultsPublished: false, startTime: new Date(Date.now() - hour).toISOString(), endTime: new Date(Date.now() + hour).toISOString() });
  expect(screen.queryByRole("button", { name: "examWorkspace.results.release" })).not.toBeInTheDocument();
  expect(within(actionHost).getByText("examWorkspace.results.statusRunning")).toBeInTheDocument();
});

it("builds the coding results from the scoreboard", async () => {
  renderStep("coding", {}, R + "?view=students");
  expect(await screen.findByRole("button", { name: "學生 1" })).toBeVisible();
  expect(mocks.getContestStandings).toHaveBeenCalledWith("exam");
  fireEvent.click(screen.getByRole("button", { name: "學生 1" }));
  expect(openStudent).toHaveBeenCalledWith("u1", ["u1"]);
});

it("charts every question as a bar", async () => {
  renderStep("paper_exam", {}, R + "?view=questions");
  expect(await screen.findByRole("figure", { name: "examWorkspace.results.questionOutcomes" })).toBeInTheDocument();
});

it("counts the students in each grade band beside the legend", () => {
  renderStep("paper_exam", {}, R + "?view=students");
  const hero = region("examWorkspace.results.classAverage");
  expect(within(hero).getByText("examWorkspace.results.gradeLow").closest("li")).toHaveTextContent("1 examWorkspace.results.peopleUnit");
  expect(within(hero).getByText("examWorkspace.results.gradeHigh").closest("li")).toHaveTextContent("0 examWorkspace.results.peopleUnit");
});

it("narrows the student list to the score column picked in the chart and clears it again", () => {
  renderStep("paper_exam");
  const hero = region("examWorkspace.results.classAverage");
  fireEvent.click(within(hero).getByRole("button", { name: /學生 7/ }));
  const filter = screen.getByRole("status", { name: "examWorkspace.results.columnFilter" });
  expect(filter).toHaveTextContent(/columnPeople/);
  expect(filter.closest("[data-list-legend]")).not.toBeNull();
  expect(openStudent).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "學生 7" }).closest("li")).toBeInTheDocument();
  fireEvent.click(within(filter).getByRole("button", { name: "button.clear" }));
  expect(screen.queryByRole("status", { name: "examWorkspace.results.columnFilter" })).not.toBeInTheDocument();
});

it("draws placeholder rows under the chart while the results load", () => {
  mocks.gradingLoading = true;
  renderStep("paper_exam");
  const rows = document.querySelectorAll("[data-results-skeleton] > *");
  expect(rows.length).toBeGreaterThan(3);
  expect(screen.queryByRole("button", { name: "學生 7" })).not.toBeInTheDocument();
});

it("slides the dashboards in only when switching between them, not when the page first appears", async () => {
  renderStep("paper_exam");
  expect(document.querySelector("[data-slide]")).toBeNull();
  fireEvent.click(within(region("examWorkspace.results.classAverage")).getByRole("button", { name: "examWorkspace.results.questionsDashboard" }));
  await waitFor(() => expect(document.querySelectorAll("[data-slide='forward']").length).toBe(2));
});

it("shows the teacher standings on the coding table, with student and problem drill-downs", async () => {
  renderStep("coding", {}, R + "?mode=table");
  const board = await screen.findByRole("region", { name: "workspace.standings.title" });
  expect(within(board).getByText("AC")).toBeVisible();
  expect(within(board).getByText("examWorkspace.results.penalty")).toBeVisible();
  fireEvent.click(within(board).getByRole("button", { name: "學生 1" }));
  expect(openStudent).toHaveBeenCalledWith("u1", ["u1"]);
  fireEvent.click(within(board).getByText("AC"));
  await waitFor(() => expect(probe.location?.search).toBe("?mode=submissions&grading_student=u1&problem=x"));
});

it("leaves individually timed exams unranked", async () => {
  renderStep("coding", { individualDurationMinutes: 60 }, R + "?mode=table");
  const board = await screen.findByRole("region", { name: "workspace.standings.title" });
  expect(within(board).getByText("學生 1")).toBeVisible();
  expect(within(board).queryByText("workspace.standings.rank")).toBeNull();
  expect(within(board).queryByText("examWorkspace.results.penalty")).toBeNull();
});

it.each([false, true])("never offers manual controls for automatic coding results (%s)", async (resultsPublished) => {
  renderStep("coding", { automaticResults: true, resultsPublished, endTime: "2020-01-01" });
  const header = within(actionHost);
  expect(await header.findByText(resultsPublished ? "examWorkspace.results.statusPublished" : "classroom:exams.judging")).toBeVisible();
  expect(header.queryByRole("button", { name: /release|retract|statusPublished/ })).toBeNull();
});
