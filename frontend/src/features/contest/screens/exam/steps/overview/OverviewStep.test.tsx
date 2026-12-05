import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { cellKey, type ResultsData } from "../results/resultsModel";
import OverviewStep from "./OverviewStep";

vi.mock("react-i18next", async () => {
  const { createInstance } = await import("i18next");
  const translations = (await import("@/i18n/locales/zh-TW/contest.json")).default;
  const i18n = createInstance();
  await i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest: translations } } });
  return {
    useTranslation: (ns: string) => ({ t: i18n.getFixedT("zh-TW", ns) }),
    initReactI18next: { type: "3rdParty", init: () => {} },
  };
});

const state = vi.hoisted(() => ({
  participants: [] as Array<{ examStatus: string }>,
  results: null as unknown as { data: ResultsData; totals: number[]; isPaper: boolean; loading: boolean; error: null },
  progress: null as { graded: number; pending: number } | null,
  appeals: [] as Array<{ id: number; status: string; waiting_for: string }>,
}));
vi.mock("../../../../contexts", () => ({ useContestAdmin: () => ({ participants: state.participants }) }));
vi.mock("../results/useResultsData", () => ({ useResultsData: () => state.results }));
vi.mock("../../../../hooks/useExamGradingProgress", () => ({
  useExamGradingProgressQuery: (_id: string, enabled: boolean) => ({ data: enabled ? state.progress : undefined }),
}));
vi.mock("../../../../hooks/useGradeAppeals", () => ({
  useGradeAppeals: (_id: string, enabled: boolean) => ({ appeals: enabled ? state.appeals : [] }),
}));
vi.mock("../../../../components/admin/statistics/useContestResultDashboard", () => ({
  useContestResultDashboard: () => ({
    data: { summary: { averageScore: 62.9, medianScore: 65, maxTotalScore: 100 }, scoreDistribution: [{ rangeLabel: "0-50", count: 1 }, { rangeLabel: "50-100", count: 3 }] },
    error: null,
  }),
}));

const contest = {
  id: "e", name: "期中考", contestType: "paper_exam", status: "published", resultsPublished: true,
  startTime: "2020-01-01T09:00:00Z", endTime: "2020-01-01T11:00:00Z", examQuestionsCount: 2,
  requiresFullscreen: true, cheatDetectionEnabled: true, webcamRequired: false,
} as unknown as ContestDetail;

const results = (): ResultsData => ({
  questions: [
    { id: "q1", label: "01", kind: "single_choice", prompt: "", maxScore: 50, counted: true, answered: 2, average: 25, rate: 0.5, unanswered: 0, zero: 1, distribution: [] },
    { id: "q2", label: "02", kind: "short_answer", prompt: "", maxScore: 50, counted: true, answered: 1, average: 10, rate: 0.2, unanswered: 1, zero: 0, distribution: [] },
  ],
  students: [{ id: "a", name: "A", rank: null, total: 80 }, { id: "b", name: "B", rank: null, total: 30 }],
  cells: new Map([
    [cellKey("q1", "a"), { score: 50, max: 50, answered: true }],
    [cellKey("q1", "b"), { score: 0, max: 50, answered: true }],
    [cellKey("q2", "a"), { score: 20, max: 50, answered: true }],
  ]),
});

const requestStep = vi.fn();
function renderOverview(overrides: Partial<ContestDetail> = {}) {
  return render(
    <MemoryRouter initialEntries={["/classrooms/c/contest/e/admin"]}>
      <ExamWorkspaceSlots.Provider value={{ actionHost: null, registerBeforeLeave: () => () => {}, requestStep }}>
        <Routes>
          <Route path="/classrooms/:classroomId/contest/:contestId/admin" element={<OverviewStep contestId="e" contest={{ ...contest, ...overrides }} />} />
        </Routes>
      </ExamWorkspaceSlots.Provider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.participants = [{ examStatus: "submitted" }, { examStatus: "submitted" }, { examStatus: "in_progress" }, { examStatus: "not_started" }];
  state.results = { data: results(), totals: [80, 30], isPaper: true, loading: false, error: null };
  state.progress = { graded: 6, pending: 2 };
  state.appeals = [{ id: 1, status: "open", waiting_for: "staff" }];
  requestStep.mockClear();
});

it("starts with the exam's settings", () => {
  renderOverview();
  const settings = screen.getByRole("region", { name: "考試設定" });
  expect(within(settings).getByText("期中考")).toBeVisible();
  expect(within(settings).getByText("2 題 · 滿分 100")).toBeVisible();
  expect(within(settings).getByText("全螢幕 · 異常偵測")).toBeVisible();
  expect(within(settings).queryByRole("heading", { name: "考試設定" })).toBeNull();
  expect(within(settings).getByText("考生").nextSibling).toHaveTextContent("4 人");
  expect(within(settings).getByText("開始").nextSibling).toHaveTextContent(/^2020\/01\/0\d \d{2}:\d{2}$/);
  expect(within(settings).getByText("結束").nextSibling).toHaveTextContent(/\d{2}:\d{2}$/);
  expect(within(settings).getByText("時長").nextSibling).toHaveTextContent("2 小時 0 分");
});

it("opens each step from its entry", () => {
  renderOverview();
  const entries = screen.getByRole("navigation", { name: "考試入口" });
  expect(within(entries).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/classrooms/c/contest/e/admin/publish", "/classrooms/c/contest/e/admin/proctor",
    "/classrooms/c/contest/e/admin/grade", "/classrooms/c/contest/e/admin/results",
  ]);
  fireEvent.click(within(entries).getByRole("link", { name: /批改/ }));
  expect(requestStep).toHaveBeenCalledWith("grade");
  expect(within(entries).getByRole("link", { name: /批改/ })).toHaveTextContent("待批 2 · 申訴 1");
  expect(within(entries).getByRole("link", { name: /批改/ })).toHaveTextContent("前往批改");
});

it("shows attempts and grading as two rings of their own", () => {
  renderOverview();
  const attempts = screen.getByRole("region", { name: "作答狀態" });
  expect(within(attempts).getByText("已交卷").nextSibling).toHaveTextContent("2");
  expect(within(attempts).getByText("作答中").nextSibling).toHaveTextContent("1");
  const grading = screen.getByRole("region", { name: "批改進度" });
  expect(within(grading).getByText("75%")).toBeVisible();
  expect(within(grading).getByText("6 / 8")).toBeVisible();
});

it("leaves the grading ring empty while nothing can be graded yet", () => {
  state.progress = null;
  renderOverview({ endTime: "2999-01-01T00:00:00Z", resultsPublished: false });
  const grading = screen.getByRole("region", { name: "批改進度" });
  expect(within(grading).getByText("—")).toBeVisible();
  expect(within(grading).queryByText("已批改")).toBeNull();
});

it("shows the pass rate, the pending appeals and the score distribution", () => {
  renderOverview();
  expect(within(screen.getByRole("region", { name: "及格率" })).getByText("1 / 2 人及格")).toBeVisible();
  expect(within(screen.getByRole("region", { name: "待處理申訴" })).getByText("1")).toBeVisible();
  const distribution = screen.getByRole("region", { name: "分數分布" });
  expect(within(distribution).getByText("62.90")).toBeVisible();
  expect(distribution.querySelectorAll("[data-band]")).toHaveLength(2);
});

it("fills in only the entry for where the exam is now", () => {
  renderOverview({ resultsPublished: false });
  const entries = screen.getByRole("navigation", { name: "考試入口" });
  expect(within(entries).getAllByRole("link").map((link) => link.getAttribute("aria-current"))).toEqual([null, null, "step", null]);
  expect(screen.queryByRole("region", { name: "考試進度" })).toBeNull();
});

it("moves on to the results once every answer is graded", () => {
  state.progress = { graded: 8, pending: 0 };
  renderOverview({ resultsPublished: false });
  const entries = screen.getByRole("navigation", { name: "考試入口" });
  expect(within(entries).getByRole("link", { current: "step" })).toHaveTextContent("成績");
});

it("tones the pass rate by how many students passed", () => {
  renderOverview();
  expect(within(screen.getByRole("region", { name: "及格率" })).getByText("50%")).toHaveAttribute("data-tone", "mid");
});

it("stacks each question's students by the score they earned", () => {
  renderOverview();
  const stacks = screen.getByRole("region", { name: "各題得分" });
  const first = within(stacks).getByRole("listitem", { name: /01/ });
  expect([...first.querySelectorAll("[data-part]")].map((part) => part.getAttribute("data-part"))).toEqual(["full", "zero"]);
  expect(within(stacks).getByRole("listitem", { name: /02/ })).toHaveTextContent("20%");
});

it("counts a coding exam's problems as its questions", () => {
  state.results = { ...state.results, isPaper: false };
  renderOverview({ contestType: "coding", examQuestionsCount: 0, problems: [{}, {}, {}] } as unknown as Partial<ContestDetail>);
  expect(within(screen.getByRole("region", { name: "考試設定" })).getByText("3 題 · 滿分 100")).toBeVisible();
  expect(screen.getByRole("region", { name: "總提交數" })).toBeVisible();
});
