import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import type { StudentOverviewData } from "./useStudentOverviewData";
import { StudentExamHome } from "./StudentExamHome";
import { StudentExamReport } from "./StudentExamReport";

const practice = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/api/repositories/contestParticipants.repository", () => ({ requestPracticeRetake: practice }));
const seatQuery = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ data: null as unknown, announcements: [] as unknown[], appeals: [] as unknown[] }));
vi.mock("./useStudentOverviewData", () => ({ useStudentOverviewData: () => state.data }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) =>
    queryKey[0] === "examCourse"
      ? { data: "資料結構 01 班" }
      : queryKey[0] === "my-seat" ? seatQuery(queryKey) : { data: state.announcements },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    // A default string, or options carrying a defaultValue with {{name}} slots filled from the same options.
    t: (key: string, arg?: string | Record<string, unknown>) =>
      typeof arg === "string"
        ? arg
        : typeof arg?.defaultValue === "string"
          ? arg.defaultValue.replace(/\{\{(\w+)\}\}/g, (_match, name) => String(arg[name]))
          : key,
    i18n: { language: "zh-TW" },
  }),
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 7, username: "s1120001", first_name: "小明" } }),
}));
vi.mock("@/features/auth/contexts/SettingsDialogContext", () => ({ useSettingsDialog: () => ({ open: vi.fn() }) }));
vi.mock("@/features/contest/hooks/useGradeAppeals", () => ({ useGradeAppeals: () => ({ appeals: state.appeals, refresh: vi.fn() }) }));
vi.mock("@/features/contest/components/GradeAppealDialog", () => ({
  default: (props: { answerId?: number; appealId?: number; inline?: boolean }) => (
    <p>appeal thread {props.answerId} {String(props.appealId)} {props.inline ? "inline" : "modal"}</p>
  ),
}));
vi.mock("../../solver/submissions/ContestProblemSubmissions", () => ({
  default: ({ codingProblemId }: { codingProblemId: string }) => <p>submissions of {codingProblemId}</p>,
}));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({ TeacherBrand: () => <span>QJudge</span> }));
vi.mock("../StudentExamSidebar", () => ({ ExamClock: () => <time>1d 02:00:00</time> }));

const contest = (overrides: Partial<ContestDetail> = {}) =>
  ({
    id: "contest-1",
    name: "期中考",
    description: "第一次期中考",
    rules: "1. 不可交談\n2. 不可使用手機",
    startTime: "2099-05-05T10:00:00.000Z",
    endTime: "2099-05-05T12:00:00.000Z",
    status: "published",
    hasJoined: true,
    canParticipate: true,
    contestType: "paper_exam",
    examStatus: "not_started",
    resultsPublished: false,
    examQuestionsCount: 12,
    isExamMonitored: true,
    requiresFullscreen: true,
    allowMultipleJoins: false,
    attendanceCheckEnabled: false,
    permissions: {},
    problems: [],
    ...overrides,
  }) as unknown as ContestDetail;

const ended = { startTime: "2020-05-05T10:00:00.000Z", endTime: "2020-05-05T12:00:00.000Z" };

function data(overrides: Partial<StudentOverviewData> = {}) {
  state.data = {
    nowMs: Date.now(),
    phase: "before",
    participant: true,
    hasAnswerRecord: false,
    paperData: { loading: false, error: null, questions: [], answers: [], results: null },
    scoreSummary: null,
    progressSummary: { totalScore: null, maxScore: 100, completedItems: 0, totalItems: 0 },
    resultItems: [],
    markedQuestionIds: new Set(),
    reload: vi.fn(),
    ...overrides,
  };
}

const items = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ key: "q" + (i + 1), label: String(i + 1), answered: true, score: 5, maxScore: 10 }));

const graded = (overrides: Partial<StudentOverviewData> = {}) =>
  data({
    phase: "after",
    hasAnswerRecord: true,
    progressSummary: { totalScore: 55, maxScore: 100, completedItems: 2, totalItems: 3 },
    resultItems: [
      { key: "q1", label: "1", answered: true, score: 30, maxScore: 40 },
      { key: "q2", label: "2", answered: true, score: 25, maxScore: 30 },
      { key: "q3", label: "3", answered: false, score: 0, maxScore: 30 },
    ],
    ...overrides,
  });

const summary = {
  summary: { average_score: 62.5, median_score: 60, max_total_score: 100 },
  score_distribution: [0, 0, 0, 1, 0, 2, 3, 1, 0, 0].map((count, i) => ({ range_label: `${i * 10}%`, count })),
};

const base = "/classrooms/c1/contest/contest-1";

function showHome(c: ContestDetail, onStartExam = vi.fn()) {
  render(
    <MemoryRouter initialEntries={[base]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId" element={<StudentExamHome contest={c} onStartExam={onStartExam} />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/report" element={<p>report page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return onStartExam;
}

function showReport(c: ContestDetail) {
  const page = (contest: ContestDetail) => (
    <MemoryRouter initialEntries={[base + "/report"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>exam page</p>} />
        <Route path="/classrooms/:classroomId/contest/:contestId/report" element={<StudentExamReport contest={contest} />} />
      </Routes>
    </MemoryRouter>
  );
  const { rerender } = render(page(c));
  return (next: ContestDetail) => rerender(page(next));
}

beforeEach(() => {
  vi.clearAllMocks();
  seatQuery.mockReturnValue({ data: { seat: null } });
  state.announcements = [];
  state.appeals = [];
});

describe("StudentExamHome", () => {
  it("switches the description and rules together without changing the exam name", () => {
    data({ phase: "during" });
    showHome(contest({
      description: "Welcome", rules: "No phones",
      instructionTranslation: { sourceLanguage: "en", translations: { "zh-TW": { description: "歡迎", rules: "禁止手機" } } },
    }));
    expect(screen.getByText("歡迎")).toBeVisible();
    expect(screen.getByText("禁止手機")).toBeVisible();
    fireEvent.click(screen.getByText("translations.showOriginal"));
    expect(screen.getByText("Welcome")).toBeVisible();
    expect(screen.getByText("No phones")).toBeVisible();
    fireEvent.click(screen.getByText("translations.showTranslation"));
    expect(screen.getByText("禁止手機")).toBeVisible();
  });

  it("puts entry before optional details and opens the patrol pass on demand", () => {
    data({ phase: "during" });
    const start = showHome(contest({
      contestType: "coding", startTime: ended.startTime, attendanceCheckEnabled: true,
      attendancePatrol: true, seatingEnabled: true, cheatDetectionEnabled: false,
    }));
    const summary = screen.getByText("codingGuide.title");
    expect(summary).toBeVisible();
    expect(summary.closest("button")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(summary);
    expect(summary.closest("button")).toHaveAttribute("aria-expanded", "true");
    const enter = screen.getByRole("button", { name: "進入考場" });
    expect(screen.getByText(/尚未排座/)).toBeVisible();
    expect(screen.getByText(/不可交談/)).toBeVisible();
    expect(screen.getByText("考試資訊").closest("button")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("img", { name: "考生證 QR" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "考生證" }));
    expect(screen.getByRole("img", { name: "考生證 QR" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    fireEvent.click(enter);
    expect(start).toHaveBeenCalledOnce();
  });
  it("locates the candidate beside the schedule without changing doors, aisles or unavailable desks", () => {
    data();
    seatQuery.mockReturnValue({ data: { seat: {
      row: 2, column: 3, doors: { front: "left", rear: "none" },
      grid: [["", null, false], [0, null, ""]],
    } } });
    showHome(contest({ seatingEnabled: true, attendanceCheckEnabled: true }));
    expect(seatQuery).toHaveBeenCalledWith(["my-seat", "contest-1", 7]);
    const room = screen.getByRole("region", { name: "我的座位" });
    expect(within(room).getByText("2-3")).toBeVisible();
    expect(within(room).getByText("第 2 排 · 第 3 欄")).toBeVisible();
    expect(room.querySelectorAll("[data-mine]")).toHaveLength(1);
    expect(room.querySelectorAll("[data-type]")[5]).toHaveAttribute("data-mine");
    expect(room.querySelectorAll('[data-type="aisle"]')).toHaveLength(2);
    expect(room.querySelectorAll('[data-type="blocked"]')).toHaveLength(1);
    expect(room.querySelectorAll('[data-type="floor"]')).toHaveLength(1);
    expect(room.querySelector("[data-side]")).toHaveAttribute("data-side", "left");
    expect(room.querySelectorAll("[data-side]")).toHaveLength(1);
    expect(screen.getByText("距離開考")).toBeVisible();
    expect(screen.getByText("考生證")).toBeVisible();
  });

  it("does not send a student excluded from seating to the proctor for a seat", () => {
    data();
    seatQuery.mockReturnValue({ data: { seat: null, excluded: true } });
    showHome(contest({ seatingEnabled: true }));
    expect(screen.getByText("seating.noSeatRequired")).toBeVisible();
    expect(screen.queryByText(/尚未排座/)).toBeNull();
  });

  it("keeps instructions ahead of the seat preview and enlarges the same room without attendance", () => {
    data();
    seatQuery.mockReturnValue({ data: { seat: { row: 1, column: 2, grid: [["", ""]] } } });
    showHome(contest({ seatingEnabled: true }));
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["考試資訊", "應試規則", "我的座位"]);
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(within(header).getByText("第一次期中考")).toBeVisible();
    const details = within(screen.getByRole("heading", { name: "考試資訊" }).closest("section")!);
    expect(details.getByText("未開始")).toBeVisible();
    const schedule = screen.getByText("時間").closest("dl")!;
    expect(within(schedule).getByText("紙本題")).toBeVisible();
    expect(details.queryByText("紙本題")).toBeNull();
    expect(details.getByText("不允許").closest("[data-status-tone]")).toHaveAttribute("data-status-tone", "danger");
    expect(screen.queryByText("考生證")).toBeNull();
    expect(screen.getByText("已啟用")).toBeVisible();
    expect(screen.getByText("必須使用")).toBeVisible();
    expect(screen.getByText("不允許")).toBeVisible();
    expect(screen.getAllByText("紙本題")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "放大檢視" }));
    const room = screen.getByRole("dialog", { name: /我的座位 1-2/ });
    expect(room.querySelectorAll("[data-type]")[1]).toHaveAttribute("data-mine");
    fireEvent.click(within(room).getByRole("button", { name: "關閉" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the configured requirements before monitoring is running", () => {
    data();
    showHome(contest({ cheatDetectionEnabled: true, requiresFullscreen: false, isExamMonitored: false }));
    expect(screen.getByText("已啟用")).toBeVisible();
    expect(screen.getByText("必須使用")).toBeVisible();
  });

  it("keeps entry available for a student waiting for an assignment", () => {
    data({ phase: "during" });
    showHome(contest({ seatingEnabled: true, startTime: ended.startTime }));
    expect(screen.getByText("尚未排座，請向監考老師確認。")).toBeVisible();
    expect(screen.getByRole("button", { name: "開始作答" })).toBeEnabled();
  });

  it("hides a withdrawn seat without showing an empty classroom", () => {
    data();
    seatQuery.mockReturnValue({ data: { seat: { row: 1, column: 1, grid: [[""]] } }, error: { status: 404 } });
    showHome(contest({ seatingEnabled: true, description: "", rules: "" }));
    expect(screen.queryByText("我的座位")).toBeNull();
    expect(screen.getByText("考試資訊")).toBeVisible();
  });

  it.each([
    { enabled: false },
    { participant: false },
    { started: true },
    { closed: true },
  ])("skips the seat query outside preparation %o", ({ enabled = true, participant = true, started, closed }) => {
    data({ participant, hasAnswerRecord: !!started });
    showHome(contest({ seatingEnabled: enabled, ...(closed ? ended : {}) }));
    expect(seatQuery).not.toHaveBeenCalled();
  });

  it("gives the notes and the time before the exam, as one page without a sidebar", () => {
    data();
    const examQuestionsCount = 137; // Distinct from any localized clock or date field.
    showHome(contest({ examQuestionsCount }));
    const header = within(screen.getByRole("banner"));
    const title = header.getByRole("heading", { level: 1, name: "期中考" });
    const course = header.getByRole("link", { name: "資料結構 01 班" });
    expect(course).toAppearBefore(title);
    expect(course).toHaveAttribute("href", "/classrooms/c1");
    expect(screen.queryByText("返回課程")).toBeNull();
    expect(screen.getByText("未開始")).toBeVisible();
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Powered by");
    expect(within(footer).getByRole("img", { name: "QJudge @Edu" })).toBeVisible();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.getByText("不可交談", { exact: false })).toBeVisible();
    expect(screen.getByText("2 小時")).toBeVisible();
    expect(screen.getByText("1d 02:00:00")).toBeVisible();
    expect(screen.queryByText(String(examQuestionsCount), { exact: false })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "考試導覽" })).toBeNull();
  });

  it("shows the admission QR when attendance check-in is on", () => {
    data();
    showHome(contest({ attendanceCheckEnabled: true }));
    expect(screen.getByRole("img", { name: "考生證 QR" })).toBeVisible();
  });

  it("enters the exam from the page's main button during the exam", () => {
    data({ phase: "during" });
    const onStartExam = showHome(contest({ startTime: "2020-05-05T10:00:00.000Z", endTime: "2099-05-05T12:00:00.000Z" }));
    expect(screen.getByText("進行中")).toBeVisible();
    const entry = screen.getByText("剩餘時間").closest("dl")!.parentElement!;
    fireEvent.click(within(entry).getByRole("button", { name: "開始作答" }));
    expect(onStartExam).toHaveBeenCalledOnce();
  });

  it("keeps the patrol entry layout when the proctor reopens a coding attempt", () => {
    data({ phase: "during", hasAnswerRecord: true });
    const resume = showHome(contest({
      contestType: "coding", startTime: ended.startTime, examStatus: "paused",
      attendancePatrol: true, attendanceCheckEnabled: true, seatingEnabled: true, cheatDetectionEnabled: false,
    }));
    expect(seatQuery).not.toHaveBeenCalled();
    expect(screen.getByText("考試資訊").closest("button")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "考生證" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "恢復作答" }));
    expect(resume).toHaveBeenCalledOnce();
  });

  it.each([
    ["paused", "恢復作答"],
    ["submitted", "重新加入"],
  ] as const)("keeps the %s action in the schedule", (examStatus, name) => {
    data({ phase: "during", hasAnswerRecord: true });
    const onStart = showHome(contest({
      startTime: "2020-05-05T10:00:00.000Z", examStatus, allowMultipleJoins: true,
    }));
    const schedule = screen.getByText("時間").closest("dl")!.parentElement!;
    const action = within(schedule).getByRole("button", { name });
    expect(action).toHaveAttribute("data-text-link");
    fireEvent.click(action);
    expect(onStart).toHaveBeenCalledOnce();
  });

  it.each([
    ["  需要核對學生證  ", "需要核對學生證"],
    ["  ", "未提供原因"],
    ["System lock: exit_fullscreen", "exit fullscreen"],
  ])("explains the lock and the next step for %s", (lockReason, reason) => {
    data({ phase: "during", hasAnswerRecord: true });
    showHome(contest({ startTime: "2020-05-05T10:00:00.000Z", examStatus: "locked", lockReason }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("作答已鎖定");
    expect(alert).toHaveTextContent(reason);
    expect(alert).toHaveTextContent("監考老師");
    expect(alert).toHaveTextContent("恢復作答");
    expect(screen.getByText("剩餘時間")).toBeVisible();
    expect(screen.queryByText("進行中")).toBeNull();
    expect(screen.queryByRole("button", { name: /開始作答|恢復作答/ })).toBeNull();
  });

  it("offers only the hand-in proof while results wait, without the hand-in record", () => {
    data({ phase: "after", hasAnswerRecord: true });
    showHome(contest({ ...ended, examStatus: "submitted", startedAt: "2020-05-05T10:02:00.000Z" }));
    expect(screen.getByText("成績未公布")).toBeVisible();
    const schedule = screen.getByText("時間").closest("dl")!.parentElement!;
    const proof = within(schedule).getByRole("button", { name: "下載交卷證明" });
    expect(proof).toHaveAttribute("data-kind", "ghost");
    expect(screen.queryByText("開始作答")).toBeNull();
    expect(screen.queryByRole("button", { name: "查看成績報告" })).toBeNull();
  });

  it("points to the report once the results are published", () => {
    graded();
    showHome(contest({ ...ended, examStatus: "submitted", resultsPublished: true }));
    expect(screen.getByText("成績已公布")).toBeVisible();
    const schedule = screen.getByText("時間").closest("dl")!.parentElement!;
    const report = within(schedule).getByRole("button", { name: "查看成績報告" });
    expect(report).toHaveAttribute("data-text-link");
    fireEvent.click(report);
    expect(screen.getByText("report page")).toBeInTheDocument();
  });

  it("names a published exam the student did not take as 未參加, without a report", () => {
    data({ phase: "after" });
    showHome(contest({ ...ended, resultsPublished: true }));
    expect(screen.getByText("未參加")).toBeVisible();
    expect(screen.queryByRole("button", { name: "查看成績報告" })).toBeNull();
  });

  it("lists the announcements", () => {
    data();
    state.announcements = [{ id: 1, title: "第二題更正", content: "範例輸出有誤", created_at: "2099-05-05T10:10:00.000Z" }];
    showHome(contest());
    expect(screen.getByText("第二題更正")).toBeVisible();
  });
});

describe("StudentExamReport", () => {
  const published = contest({ ...ended, examStatus: "submitted", resultsPublished: true, startedAt: "2020-05-05T10:02:00.000Z", leftAt: "2020-05-05T11:40:00.000Z" });

  it("sends a student back to the exam page while results are unpublished", () => {
    data({ phase: "after" });
    showReport(contest({ ...ended, examStatus: "submitted" }));
    expect(screen.getByText("exam page")).toBeInTheDocument();
  });

  it("hides cached grades when publication is withdrawn from an open report", () => {
    graded();
    const updateContest = showReport(published);
    expect(screen.getByText("55")).toBeVisible();
    updateContest({ ...published, resultsPublished: false });
    expect(screen.getByText("exam page")).toBeVisible();
    expect(screen.queryByText("55")).toBeNull();
    expect(screen.queryByRole("figure", { name: "各題得分分布" })).toBeNull();
  });

  it("leads with the student's own total beside their per-question chart", () => {
    graded({ scoreSummary: summary as never });
    showReport(published);
    expect(screen.getByRole("button", { name: "你的成績" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("55")).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "各題得分分布" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["各題得分分布", "各題得分", "交卷紀錄"]);
  });

  describe("per-question class comparison", () => {
    const items = [
      { key: "q1", label: "1", answered: true, score: 40, maxScore: 40 },
      { key: "q2", label: "2", answered: true, score: 0, maxScore: 10 },
    ];
    const withQuestions = {
      ...summary,
      questions: [
        { question_id: "q1", max_score: 40, average_score: 30, score_rate: 75 },
        { question_id: "q2", max_score: 10, average_score: 6, score_rate: 60 },
      ],
    };

    it("marks the class average beside each question's own score when the class summary has it", () => {
      graded({ scoreSummary: withQuestions as never, resultItems: items });
      showReport(published);
      const chart = screen.getByRole("figure", { name: "各題與班級平均" });
      expect(chart.querySelectorAll("[data-average]")).toHaveLength(2);
      expect(chart.querySelector('circle[data-outcome="full"]')).not.toBeNull();
      expect(chart.querySelector('circle[data-outcome="zero"]')).not.toBeNull();
    });

    it("runs each line from the class average toward the student's own score", () => {
      graded({ scoreSummary: withQuestions as never, resultItems: items });
      showReport(published);
      const chart = screen.getByRole("figure", { name: "各題與班級平均" });
      const lines = chart.querySelectorAll("line[data-reach]");
      // Question 1 scored above the class (reach up); question 2 scored below it (reach down).
      expect([...lines].map((line) => line.getAttribute("data-reach"))).toEqual(["up", "down"]);
    });

    it("names a question's own score and the class average in a card while it is hovered", () => {
      graded({ scoreSummary: withQuestions as never, resultItems: items });
      showReport(published);
      const chart = screen.getByRole("figure", { name: "各題與班級平均" });
      expect(screen.queryByRole("tooltip")).toBeNull();
      const second = chart.querySelectorAll("[data-hit]")[1];
      fireEvent.mouseEnter(second);
      const tip = screen.getByRole("tooltip");
      expect(within(tip).getByText("第 2 題")).toBeInTheDocument();
      expect(within(tip).getByText("你的得分")).toBeInTheDocument();
      expect(within(tip).getByText("0 / 10")).toBeInTheDocument();
      expect(within(tip).getByText("班級平均")).toBeInTheDocument();
      expect(within(tip).getByText("6 / 10")).toBeInTheDocument();
      expect(within(tip).getByText("60%")).toBeInTheDocument();
      fireEvent.mouseLeave(second);
      expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("shows the same card to a keyboard user who focuses a question", () => {
      graded({ scoreSummary: withQuestions as never, resultItems: items });
      showReport(published);
      const first = screen.getByRole("figure", { name: "各題與班級平均" }).querySelectorAll("[data-hit]")[0];
      fireEvent.focus(first);
      expect(within(screen.getByRole("tooltip")).getByText("40 / 40")).toBeInTheDocument();
      fireEvent.blur(first);
      expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("explains the tick in the legend", () => {
      graded({ scoreSummary: withQuestions as never, resultItems: items });
      showReport(published);
      const entry = screen.getByText("班級平均", { selector: "li" });
      expect(entry).toHaveAttribute("data-mark", "average");
    });

    it("matches a coding problem to its class average by the problem, not the contest binding", () => {
      const coding = contest({
        ...published,
        contestType: "coding",
        problems: [{ id: "binding-1", problemId: "cp1", label: "A", title: "Sum" }] as never,
      });
      graded({
        scoreSummary: { ...summary, questions: [{ question_id: "cp1", max_score: 100, average_score: 50, score_rate: 50 }] } as never,
        resultItems: [{ key: "binding-1", label: "A", answered: true, score: 100, maxScore: 100 }],
      });
      showReport(coding);
      expect(screen.getByRole("figure", { name: "各題與班級平均" }).querySelectorAll("[data-average]")).toHaveLength(1);
    });

    it("also shows a question's score on hover when there is no class average to compare", () => {
      graded({ scoreSummary: summary as never, resultItems: items });
      showReport(published);
      fireEvent.mouseEnter(screen.getByRole("figure", { name: "各題得分分布" }).querySelectorAll("[data-hit]")[0]);
      const tip = screen.getByRole("tooltip");
      expect(within(tip).getByText("40 / 40")).toBeInTheDocument();
      expect(within(tip).queryByText("班級平均")).toBeNull();
    });

    it("keeps the plain columns when the class summary has no per-question figures", () => {
      graded({ scoreSummary: summary as never, resultItems: items });
      showReport(published);
      expect(screen.getByRole("figure", { name: "各題得分分布" }).querySelector("[data-average]")).toBeNull();
    });
  });

  it("switches to the class average and the class distribution, marking only the student", () => {
    graded({ scoreSummary: summary as never });
    showReport(published);
    fireEvent.click(screen.getByRole("button", { name: "班級平均" }));
    expect(screen.getByRole("button", { name: "班級平均" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("62.5")).toBeInTheDocument();
    const chart = screen.getByRole("figure", { name: "全班分數分布" });
    expect(within(chart).queryAllByRole("button")).toHaveLength(0);
    expect(within(chart).getByRole("img", { name: "你" })).toBeInTheDocument();
  });

  it("names how many classmates sit in a score range when its column is hovered, with nobody named", () => {
    graded({ scoreSummary: summary as never });
    showReport(published);
    fireEvent.click(screen.getByRole("button", { name: "班級平均" }));
    const chart = screen.getByRole("figure", { name: "全班分數分布" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(chart.querySelector('[data-column-hit="5"]')!);
    expect(within(screen.getByRole("tooltip")).getByText("50–60 分 · 共 2 人")).toBeInTheDocument();
    fireEvent.mouseLeave(chart.querySelector('[data-column-hit="5"]')!);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("marks the student's own block by a colour of its own, with no label written on it", () => {
    graded({ scoreSummary: summary as never });
    showReport(published);
    fireEvent.click(screen.getByRole("button", { name: "班級平均" }));
    const own = screen.getByRole("figure", { name: "全班分數分布" }).querySelector("[data-hl]")!;
    expect(own.querySelector("text")).toBeNull();
  });

  it("colours every block of the class distribution by its score band and stresses only the student's own", () => {
    graded({ scoreSummary: summary as never });
    showReport(published);
    fireEvent.click(screen.getByRole("button", { name: "班級平均" }));
    const chart = screen.getByRole("figure", { name: "全班分數分布" });
    const bands = chart.querySelectorAll("[data-grade]");
    // The same palette as the teacher's dashboard: all blocks carry a band, none is left a neutral grey.
    expect(bands.length).toBe(chart.querySelectorAll("g[class*='unit']").length);
    expect(chart.querySelectorAll("[data-hl]")).toHaveLength(1);
    expect(chart.querySelector("[data-hl]")).toHaveAttribute("data-grade");
  });

  it("links back to the exam notes and downloads the report from the title bar", () => {
    graded();
    showReport(published);
    expect(screen.getByRole("link", { name: "返回課程" })).toHaveAttribute("href", "/classrooms/c1");
    expect(screen.getByRole("button", { name: "下載成績報告" })).toBeVisible();
    // The report is only reachable once results are out, and the exam page lists the type: neither is repeated here.
    expect(screen.queryByText("成績已公布")).toBeNull();
    expect(screen.queryByText("紙本題")).toBeNull();
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: "考試說明" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "考試說明" }));
    expect(screen.getByText("exam page")).toBeInTheDocument();
  });

  it("keeps the student's own view alone when the class summary is missing", () => {
    graded();
    showReport(published);
    expect(screen.queryByRole("button", { name: "班級平均" })).toBeNull();
    expect(screen.queryByRole("figure", { name: "全班分數分布" })).toBeNull();
    expect(screen.getByText("/ 40")).toBeVisible();
  });

  it("has no section tabs, even when the report runs long", () => {
    graded({ resultItems: items(12) });
    showReport(published);
    expect(screen.queryByRole("navigation", { name: "段落" })).toBeNull();
  });

  const paperAnswer = {
    loading: false,
    error: null,
    questions: [{ id: "q1", contestId: "contest-1", questionType: "short_answer", prompt: "Explain", options: [], score: 40, order: 1 }] as never,
    answers: [],
    results: { answers: [{ id: 11, questionId: "q1", answer: { text: "ok" }, score: 30, effectiveScore: 30, effectiveMaxScore: 40 }] } as never,
  };

  it("names each paper question by the start of its prompt, led by its type icon", () => {
    graded({ paperData: paperAnswer });
    showReport(published);
    const row = screen.getByRole("listitem", { name: "第 1 題" });
    expect(within(row).getByText("Explain")).toBeVisible();
    // The mocked translator returns the key; the type is an icon named by it, not a text label.
    const icon = within(row).getByRole("img", { name: "questionType.label.short_answer" });
    expect(within(row).queryByText("questionType.label.short_answer")).toBeNull();
    expect(icon.compareDocumentPosition(within(row).getByText("Explain")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows a question under appeal as its status, with no separate mark or colour", () => {
    state.appeals = [{ id: 5, exam_answer: 11, status: "open" }];
    graded({ paperData: paperAnswer, resultItems: [{ key: "q1", label: "1", answered: true, score: 30, maxScore: 40 }] });
    showReport(published);
    const row = screen.getByRole("listitem", { name: "第 1 題" });
    expect(within(row).getAllByText("申訴中")).toHaveLength(1);
    // The chart still reads the score: this one is partial, not a special appeal colour.
    const chart = screen.getByRole("figure", { name: "各題得分分布" });
    expect(chart.querySelector('[data-outcome="appeal"]')).toBeNull();
    expect(chart.querySelector('rect[data-outcome="partial"]')).not.toBeNull();
  });

  it("draws a zero-score question as a full-height red column, so it warns instead of looking empty", () => {
    graded({ resultItems: [{ key: "q1", label: "1", answered: true, score: 0, maxScore: 40 }] });
    showReport(published);
    const chart = screen.getByRole("figure", { name: "各題得分分布" });
    const bar = chart.querySelector('rect[data-outcome="zero"]');
    const track = chart.querySelector("rect.track, rect[class*='track']");
    expect(bar).not.toBeNull();
    expect(bar!.getAttribute("height")).toBe(track!.getAttribute("height"));
  });

  it("calls a partly earned answer partial, even when the server marks it correct", () => {
    graded({
      paperData: {
        ...paperAnswer,
        results: { answers: [{ id: 11, questionId: "q1", answer: { text: "ok" }, isCorrect: true, score: 30, effectiveScore: 30, effectiveMaxScore: 40 }] } as never,
      },
    });
    showReport(published);
    const row = screen.getByRole("listitem", { name: "第 1 題" });
    expect(within(row).getByText("部分得分")).toBeVisible();
    expect(within(row).queryByText("正確")).toBeNull();
  });

  it("keeps the appeal inside an opened question, with the thread on the page", () => {
    graded({ paperData: paperAnswer });
    showReport(published);
    const row = screen.getByRole("listitem", { name: "第 1 題" });
    expect(within(row).queryByRole("button", { name: /申訴/ })).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: /第 1 題/ }));
    const detail = screen.getByRole("region", { name: "第 1 題作答詳情" });
    expect(within(detail).getByText("appeal thread 11 undefined inline")).toBeInTheDocument();
  });

  it("marks a question that has an appeal and opens its thread", () => {
    state.appeals = [{ id: 5, exam_answer: 11, status: "open" }];
    graded({ paperData: paperAnswer });
    showReport(published);
    const row = screen.getByRole("listitem", { name: "第 1 題" });
    expect(within(row).getByText("申訴中")).toBeVisible();
    fireEvent.click(within(row).getByRole("button", { name: /第 1 題/ }));
    expect(screen.getByText("appeal thread 11 5 inline")).toBeInTheDocument();
  });

  it("reports a failed answer load once", () => {
    graded({ paperData: { loading: false, error: "作答紀錄暫時無法載入", questions: [], answers: [], results: null } });
    showReport(published);
    expect(screen.getAllByText("作答紀錄暫時無法載入")).toHaveLength(1);
  });

  it("opens a coding question's own submissions in its row, with no separate section or standings", async () => {
    graded({ resultItems: [{ key: "p1", label: "A", answered: true, score: 10, maxScore: 10 }] });
    showReport(
      contest({
        ...ended,
        contestType: "coding",
        examStatus: "submitted",
        resultsPublished: true,
        problems: [{ id: "p1", problemId: "cp1", label: "A", title: "Sum" }] as never,
      }),
    );
    expect(screen.queryByRole("heading", { level: 2, name: "繳交紀錄" })).toBeNull();
    expect(screen.queryByText("排行榜")).toBeNull();
    expect(screen.queryByText("submissions of cp1")).toBeNull();
    const row = screen.getByRole("listitem", { name: "第 A 題" });
    fireEvent.click(within(row).getByRole("button", { name: /第 A 題/ }));
    expect(await screen.findByText("submissions of cp1")).toBeInTheDocument();
  });

  it("lists the hand-in record with the time spent and no integrity events", () => {
    graded();
    showReport(contest({
      ...published,
      attendanceCheckEnabled: true,
      attendanceStatus: { checkInStatus: "photo_confirmed", checkOutStatus: "missing" } as never,
    }));
    for (const step of ["簽到", "開始作答", "交卷", "簽退", "作答時長"]) expect(screen.getByText(step)).toBeVisible();
    expect(screen.getByText("1:38")).toBeVisible();
    expect(screen.queryByText(/全螢幕|離開/)).toBeNull();
    // Each step has its own icon, and its date stands at the same size as its time.
    const record = screen.getByRole("heading", { level: 2, name: "交卷紀錄" }).closest("section")!;
    expect(record.querySelectorAll("svg")).toHaveLength(5);
    const start = within(record).getByText("開始作答").closest("li")!;
    expect(within(start).getByText("5/5")).toBeVisible();
  });

  it("leaves check-in out of the record when the exam has no attendance check", () => {
    graded();
    showReport(published);
    expect(screen.getByText("開始作答")).toBeVisible();
    expect(screen.queryByText("簽到")).toBeNull();
  });
});

describe("promptTitle", () => {
  it("takes the first line of text, without markup or code", async () => {
    const { promptTitle } = await import("./ReportQuestions");
    expect(promptTitle("## **Consider** the `code`:\n\n```cpp\nint x;\n```")).toBe("Consider the code:");
    expect(promptTitle("```cpp\nint x;\n```\nWhat does it print?")).toBe("What does it print?");
    expect(promptTitle("![fig](a.png)\nExplain")).toBe("fig");
    expect(promptTitle("x".repeat(100))).toBe("x".repeat(80) + "…");
    expect(promptTitle("")).toBeUndefined();
    expect(promptTitle(undefined)).toBeUndefined();
  });
});

describe("individual coding exam", () => {
  const exam = contest({ contestType: "coding", individualDurationMinutes: 45, startTime: ended.startTime });

  it("keeps the report and requires confirmation before archiving a practice attempt", async () => {
    graded();
    practice.mockRejectedValueOnce(new Error("stale"));
    showHome({ ...exam, examStatus: "submitted", practiceAttemptId: "old", startedAt: ended.startTime });
    expect(screen.getByText("查看成績報告")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "再次練習" }));
    expect(practice).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByText("再次練習"));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(practice).toHaveBeenCalledWith(exam.id, "old");
  });

  it("keeps ordinary exams and expired practice windows closed", () => {
    graded();
    showHome({ ...exam, examStatus: "submitted", allowMultipleJoins: true, startedAt: ended.startTime });
    expect(screen.queryByText("再次練習")).toBeNull();
    showHome({ ...exam, ...ended, examStatus: "submitted", practiceAttemptId: "old" });
    expect(screen.queryByText("再次練習")).toBeNull();
  });

  it.each([45, 90])("pairs the %i minute limit with the start action before entry", (minutes) => {
    data();
    showHome({ ...exam, individualDurationMinutes: minutes });
    const schedule = screen.getByText("開放時間").closest("dl")!;
    expect(within(schedule).getByText("程式題")).toBeVisible();
    const cutoff = within(schedule).getByText("最晚開始").nextElementSibling!;
    expect(cutoff.querySelector("time")).toHaveAttribute("datetime", minutes === 45 ? "2099-05-05T11:15:00.000Z" : "2099-05-05T10:30:00.000Z");
    const limit = screen.getByText("作答時間").closest("dl")!;
    expect(limit.querySelector("time")).toHaveTextContent(`${minutes} 分鐘`);
    expect(limit.parentElement).toContainElement(screen.getByRole("button", { name: "開始作答" }));
    const facts = screen.getByRole("heading", { name: "考試資訊" }).closest("section")!;
    expect(within(facts).getByText("計時方式")).toBeVisible();
    expect(screen.queryByText("1d 02:00:00")).toBeNull();
    expect(screen.getByRole("button", { name: "開始作答" })).toBeEnabled();
  });

  it("shows the personal deadline and remaining time after entry", () => {
    const startedAt = "2026-12-13T09:15:00.000Z";
    const deadlineAt = "2026-12-13T10:00:00.000Z";
    data({ nowMs: Date.parse(startedAt) + 60000, phase: "during", hasAnswerRecord: true });
    showHome({ ...exam, startedAt, deadlineAt, examStatus: "paused" });
    expect(screen.queryByText("最晚開始")).toBeNull();
    expect(screen.queryByText("計時方式")).toBeNull();
    expect(screen.getByText("自動交卷時間").parentElement).toHaveTextContent(
      new Date(deadlineAt).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false }),
    );
    const entry = screen.getByText("剩餘時間").closest("dl")!.parentElement!;
    expect(within(entry).getByText("1d 02:00:00")).toBeVisible();
    expect(within(entry).getByRole("button", { name: "恢復作答" })).toBeEnabled();
  });

  it("closes entry before the last possible hand-in", () => {
    data({ nowMs: Date.parse(exam.endTime) - 45 * 60000 });
    showHome(exam);
    expect(screen.getByText("已截止入場")).toBeVisible();
    expect(screen.queryByText("計時方式")).toBeNull();
    expect(screen.queryByRole("button", { name: "開始作答" })).toBeNull();
  });

  it.each([
    ["fixed with published results", { individualDurationMinutes: null, resultsPublished: true }],
    ["individual after the last start", { individualDurationMinutes: 45 }],
  ] as const)("keeps both re-entry and the report available for %s", (_, overrides) => {
    data({ nowMs: Date.parse("2026-12-13T09:45:00Z"), phase: "after", hasAnswerRecord: true });
    const onStart = showHome({ ...exam, ...overrides, examStatus: "submitted", allowMultipleJoins: true,
      startedAt: "2026-12-13T09:15:00Z", deadlineAt: "2026-12-13T10:00:00Z", endTime: "2026-12-13T10:15:00Z" });
    fireEvent.click(screen.getByRole("button", { name: "重新加入" }));
    expect(onStart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "查看成績報告" }));
    expect(screen.getByText("report page")).toBeVisible();
  });

  it("keeps re-entry alongside check-out", () => {
    data({ phase: "after" });
    showHome(contest({ startTime: ended.startTime, examStatus: "submitted", allowMultipleJoins: true,
      attendanceStatus: { canCheckOut: true, canStartExam: true } as ContestDetail["attendanceStatus"] }));
    expect(screen.getByRole("button", { name: "前往簽退" })).toBeVisible();
    expect(screen.getByRole("button", { name: "重新加入" })).toBeVisible();
  });

  it("withholds the report while judging", () => {
    data();
    showHome({ ...exam, examStatus: "submitted", problems: [{ userStatus: "judging" }] as ContestDetail["problems"] });
    expect(screen.getByText("評測中")).toBeVisible();
    expect(screen.queryByRole("button", { name: /報告|證明/ })).toBeNull();
  });

  it("opens the personal report without class publication", () => {
    data();
    showHome({ ...exam, examStatus: "submitted" });
    fireEvent.click(screen.getByRole("button", { name: "查看成績報告" }));
    expect(screen.getByText("report page")).toBeVisible();
  });
});
