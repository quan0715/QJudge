import { useEffect } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import type { QuestionProgress } from "../../settings/grading/gradingTypes";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import GradeStep from "./GradeStep";

const mocks = vi.hoisted(() => ({
  requestStep: vi.fn(),
  openStudent: vi.fn(),
  questionProgress: [] as QuestionProgress[],
  appeals: [] as GradeAppeal[],
  codingData: {
    questions: [
      {
        id: "p1",
        label: "A",
        kind: "coding" as const,
        prompt: "Two Sum",
        maxScore: 100,
        counted: true,
        answered: 2,
        average: 50,
        rate: 0.5,
        unanswered: 0,
        zero: 1,
        distribution: [],
      },
    ],
    students: [
      { id: "u1", name: "Alice", rank: 1, total: 100, solved: 1, submissions: 2 },
      { id: "u2", name: "Bob", rank: 2, total: 0, solved: 0, submissions: 3 },
    ],
    cells: new Map([
      ["p1:u1", { score: 100, max: 100, status: "AC", tries: 2, answered: true }],
      ["p1:u2", { score: 0, max: 100, status: "WA", tries: 3, answered: true }],
    ]),
  },
}));

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return { useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }) };
});

vi.mock("../../settings/grading", () => ({
  useGradingData: () => ({
    loading: false,
    questionProgress: mocks.questionProgress,
    answers: [],
    students: [],
    answersByQuestion: new Map(),
    answersByStudent: new Map(),
    reloadAnswers: vi.fn(),
    refreshData: vi.fn(),
  }),
}));

vi.mock("../../../hooks/useGradeAppeals", () => ({
  useGradeAppeals: () => ({ appeals: mocks.appeals }),
}));

vi.mock("./results/useResultsData", () => ({
  useResultsData: () => ({
    loading: false,
    error: null,
    data: mocks.codingData,
    totals: [100, 0],
  }),
}));

vi.mock("../../settings/ContestWorkbenchScreen", () => ({
  default: ({ workspaceMode, gradeAction }: { workspaceMode?: string; gradeAction?: unknown }) => (
    <div
      data-testid="grading-workbench"
      data-mode={workspaceMode}
      data-has-grade-action={String(Boolean(gradeAction))}
    >
      Grading Workbench
    </div>
  ),
}));

vi.mock("../../ContestSubmissionListScreen", () => ({
  default: ({ embedded }: { embedded?: boolean }) => (
    <div data-testid="coding-submissions" data-embedded={String(Boolean(embedded))}>
      Submission List
    </div>
  ),
}));

const probe: { search: string } = { search: "" };
function LocationProbe() {
  const { search } = useLocation();
  useEffect(() => {
    probe.search = search;
  });
  return null;
}

const baseExam: ContestDetail = {
  id: "e1",
  name: "期中考",
  status: "published",
  contestType: "paper_exam",
  resultsPublished: true,
  startTime: "2026-05-01T00:00:00.000Z",
  endTime: "2026-05-01T02:00:00.000Z",
} as ContestDetail;

function renderGrade(contest: ContestDetail = baseExam, url = "/classrooms/c1/contest/e1/admin/grade") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ExamWorkspaceSlots.Provider
        value={{
          actionHost: null,
          registerBeforeLeave: () => () => {},
          requestStep: mocks.requestStep,
          openStudent: mocks.openStudent,
        }}
      >
        <Routes>
          <Route
            path="/classrooms/:classroomId/contest/:contestId/admin/grade"
            element={
              <>
                <GradeStep contestId={contest.id} contest={contest} />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </ExamWorkspaceSlots.Provider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  probe.search = "";
  mocks.questionProgress = [
    {
      questionId: "q1",
      questionIndex: 1,
      questionLabel: "1",
      questionType: "single_choice",
      prompt: "1+1=?",
      maxScore: 20,
      totalAnswers: 10,
      gradedCount: 10,
      progressPercent: 100,
      isObjective: true,
    },
    {
      questionId: "q2",
      questionIndex: 2,
      questionLabel: "2",
      questionType: "essay",
      prompt: "Explain TCP handshake",
      maxScore: 80,
      totalAnswers: 10,
      gradedCount: 6,
      progressPercent: 60,
      isObjective: false,
    },
  ];
  mocks.appeals = [
    {
      id: 1,
      exam_answer: 11,
      question_id: "q2",
      question_order: 1,
      question_label: "2",
      question_prompt: "Explain TCP handshake",
      student_id: 7,
      student_username: "alice",
      status: "open",
      waiting_for: "staff",
      created_at: "2026-05-02T00:00:00Z",
      closed_at: null,
      closed_by: null,
      last_message_at: "2026-05-02T01:00:00Z",
    },
  ];
});

describe("GradeStep", () => {
  it("renders the 50/50 grade dashboard with question-unit donut and card grid without mounting the workbench immediately", () => {
    renderGrade();
    expect(screen.queryByTestId("grading-workbench")).toBeNull();

    const summary = screen.getByRole("region", { name: "批改進度總覽" });
    expect(within(summary).getByRole("img", { name: "題目批改狀態" })).toBeVisible();
    const legend = within(summary).getByRole("group", { name: "題目批改狀態" });
    expect(within(legend).getByRole("button", { name: /自動批改.*1 題/ })).toBeVisible();
    expect(within(legend).getByRole("button", { name: /申訴爭議中.*1 題/ })).toBeVisible();

    const hero = screen.getByRole("region", { name: "批改" });
    expect(hero).toHaveAttribute("data-entry", "grade");
    expect(within(hero).getByText("60%")).toBeVisible();
    expect(within(hero).getByText(/已批改 6 \/ 10 份人工評分作答/)).toBeVisible();
    expect(within(hero).getByRole("button", { name: /繼續批改/ })).toHaveAttribute(
      "data-emphasis",
      "primary",
    );

    // Filter cards via donut legend click and clear filter
    expect(screen.getByRole("button", { name: /1\+1=\?/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Explain TCP handshake/ })).toBeVisible();
    fireEvent.click(within(legend).getByRole("button", { name: /申訴爭議中/ }));
    expect(screen.queryByRole("button", { name: /1\+1=\?/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Explain TCP handshake/ })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "顯示全部" }));
    expect(screen.getByRole("button", { name: /1\+1=\?/ })).toBeVisible();
  });

  it("drills into the grading workbench on CTA click and opens deep links directly without gradeAction", async () => {
    renderGrade();
    fireEvent.click(screen.getByRole("button", { name: /繼續批改/ }));
    const workbench = await screen.findByTestId("grading-workbench");
    expect(workbench).toBeVisible();
    expect(workbench).toHaveAttribute("data-has-grade-action", "false");
    expect(probe.search).toContain("mode=work");
    expect(probe.search).toContain("grading_question=q2");

    renderGrade(baseExam, "/classrooms/c1/contest/e1/admin/grade?grading_question=q1");
    expect(screen.getAllByTestId("grading-workbench").length).toBeGreaterThan(0);
  });

  it("supports the appeals tab with open dispute filters, opens StudentDrawer, and drills to appeal review", async () => {
    renderGrade();
    fireEvent.click(screen.getByRole("button", { name: /成績申訴/ }));
    expect(screen.getByRole("button", { name: "爭議中 (1)" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "alice" }));
    expect(mocks.openStudent).toHaveBeenCalledWith("7", ["7"]);

    fireEvent.click(screen.getByRole("button", { name: "已結案 (0)" }));
    expect(screen.getByText("此篩選條件目前沒有申訴案件")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "爭議中 (1)" }));

    fireEvent.click(screen.getByRole("button", { name: "前往改分" }));
    expect(await screen.findByTestId("grading-workbench")).toBeVisible();
    expect(probe.search).toContain("grading_question=q2");
    expect(probe.search).toContain("grading_student=7");
  });

  it("switches hero primary CTA to Go to results once all manual grading and appeals are done", () => {
    mocks.questionProgress[1] = {
      ...mocks.questionProgress[1],
      gradedCount: 10,
      progressPercent: 100,
    };
    mocks.appeals = [];

    renderGrade();
    const hero = screen.getByRole("region", { name: "批改" });
    const resultsBtn = within(hero).getByRole("button", { name: /前往成績頁/ });
    expect(resultsBtn).toHaveAttribute("data-emphasis", "primary");
    fireEvent.click(resultsBtn);
    expect(mocks.requestStep).toHaveBeenCalledWith("results");
  });

  it("renders the coding grade dashboard with submission stats and embedded submissions list", () => {
    renderGrade({ ...baseExam, contestType: "coding", resultsPublished: false });
    expect(screen.getByRole("region", { name: "判題與解題概況" })).toBeVisible();
    const hero = screen.getByRole("region", { name: "批改" });
    expect(within(hero).getByText("5")).toBeVisible();
    expect(within(hero).getByText("自動判題")).toBeVisible();
    expect(screen.getByTestId("coding-submissions")).toBeVisible();
  });
});
