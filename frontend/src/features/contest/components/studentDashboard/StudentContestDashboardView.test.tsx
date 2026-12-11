import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useState,
  type ChangeEventHandler,
  type ComponentProps,
  type ReactNode,
} from "react";
import type {
  ContestDetail,
} from "@/core/entities/contest.entity";
import { getExamQuestions } from "@/infrastructure/api/repositories/examQuestions.repository";
import {
  getExamResults,
  getMyExamAnswers,
} from "@/infrastructure/api/repositories/examAnswers.repository";
import { getExamDashboardSummary } from "@/infrastructure/api/repositories/exam.repository";
import userEvent from "@testing-library/user-event";
import StudentContestDashboard from "./StudentContestDashboardView";
import { ExamReviewSlotContext } from "../../contexts/ExamReviewSlotContext";

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tanstack/react-query")>(),
  useQueryClient: () => ({ invalidateQueries: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string, values?: Record<string, unknown>) =>
      (fallback ?? _key).replace(/{{(\w+)}}/g, (match, key) => String(values?.[key] ?? match)),
  }),
  initReactI18next: {
    type: "3rdParty",
    init: () => {},
  },
}));

vi.mock("@carbon/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@carbon/react")>();
  return ({
  ...actual,
  Accordion: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AccordionItem: ({ title, children }: { title: ReactNode; children: ReactNode }) => <div>{title}{children}</div>,
  Button: ({
    children,
    disabled,
    onClick,
  }: {
    children: ReactNode;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button type="button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  ButtonSet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  InlineNotification: ({
    title,
    subtitle,
  }: {
    title: ReactNode;
    subtitle: ReactNode;
  }) => (
    <div>
      <span>{title}</span>
      <span>{subtitle}</span>
    </div>
  ),
  Modal: ({
    open,
    children,
  }: {
    open: boolean;
    children: ReactNode;
  }) => (open ? <div role="dialog">{children}</div> : null),
  Select: ({
    children,
    value,
    onChange,
  }: {
    children: ReactNode;
    value: string;
    onChange?: ChangeEventHandler<HTMLSelectElement>;
  }) => (
    <select value={value} onChange={onChange}>
      {children}
    </select>
  ),
  SelectItem: ({ value, text }: { value: string; text: string }) => (
    <option value={value}>{text}</option>
  ),
  ProgressBar: ({ value }: { value: number }) => (
    <div data-testid="progress-bar" data-value={value} />
  ),
  SkeletonPlaceholder: () => <div data-testid="skeleton-placeholder" />,
  Tab: actual.Tab,
  TabList: actual.TabList,
  Tabs: actual.Tabs,
  Tag: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  TextInput: () => <input aria-label="text input" />,
});
});

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "white" }),
}));

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "student-1", username: "student", role: "student" },
    loading: false,
    setUser: () => {},
    checkUser: () => {},
    logout: async () => {},
  }),
}));

vi.mock("@carbon/icons-react", () => {
  const Icon = () => <span aria-hidden="true" />;
  return {
    ArrowRight: Icon,
    CheckmarkOutline: Icon,
    Locked: Icon,
    PauseFilled: Icon,
    ErrorFilled: Icon,
    WarningAltFilled: Icon,
    CircleDash: Icon,
    Boolean: Icon,
    Checkbox: Icon,
    Code: Icon,
    GroupObjects: Icon,
    Pen: Icon,
    RadioButton: Icon,
    Checkmark: Icon,
    CheckmarkFilled: Icon,
    CloseFilled: Icon,
    InProgress: Icon,
    InformationFilled: Icon,
    Warning: Icon,
    Document: Icon,
    Download: Icon,
    Flag: Icon,
    Launch: Icon,
    Login: Icon,
    Play: Icon,
    QrCode: Icon,
    Renew: Icon,
    Time: Icon,
    WarningAlt: Icon,
  };
});

vi.mock("@/shared/ui/MobileActionFooter", () => ({
  MobileActionFooter: () => null,
}));

vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  downloadMyReport: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/examQuestions.repository", () => ({
  getExamQuestions: vi.fn(async () => []),
}));

vi.mock("@/infrastructure/api/repositories/examAnswers.repository", () => ({
  getExamResults: vi.fn(async () => ({ answers: [], totalScore: 0, maxTotalScore: 0 })),
  getMyExamAnswers: vi.fn(async () => []),
}));

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getExamDashboardSummary: vi.fn(async () => ({
    contest: {
      id: "contest-1",
      name: "測試競賽",
      course: "",
      contest_type: "paper_exam",
      participant_count: 2,
      completed_count: 2,
      results_published: true,
    },
    summary: {
      average_score: 75,
      median_score: 75,
      max_total_score: 100,
    },
    score_distribution: [
      { range_label: "0-9%", count: 0 },
      { range_label: "10-19%", count: 0 },
      { range_label: "20-29%", count: 0 },
      { range_label: "30-39%", count: 0 },
      { range_label: "40-49%", count: 0 },
      { range_label: "50-59%", count: 1 },
      { range_label: "60-69%", count: 0 },
      { range_label: "70-79%", count: 1 },
      { range_label: "80-89%", count: 0 },
      { range_label: "90-100%", count: 0 },
    ],
    questions: [],
  })),
}));


const createContest = (
  overrides: Partial<ContestDetail> = {},
): ContestDetail =>
  ({
    id: "contest-1",
    name: "測試競賽",
    description: "競賽說明",
    startTime: "2099-05-05T10:00:00.000Z",
    endTime: "2099-05-05T12:00:00.000Z",
    status: "published",
    hasJoined: true,
    canParticipate: true,
    contestType: "coding",
    cheatDetectionEnabled: false,
    scoreboardVisibleDuringContest: false,
    allowMultipleJoins: false,
    resultsPublished: false,
    examQuestionsCount: 0,
    isExamMonitored: false,
    requiresFullscreen: false,
    canSubmitExam: true,
    examStatus: "not_started",
    permissions: {
      canSwitchView: true,
      canEditContest: false,
      canToggleStatus: false,
      canDeleteContest: false,
      canPublishProblems: false,
      canViewAllSubmissions: false,
      canViewFullScoreboard: false,
      canManageClarifications: false,
    },
    problems: [
      {
        id: "binding-1",
        problemId: "problem-1",
        label: "A",
        title: "Two Sum",
        score: 50,
        maxScore: 50,
      },
    ],
    rules: "規則",
    ...overrides,
  }) as ContestDetail;

const renderDashboard = (
  contest: ContestDetail,
  props: Partial<ComponentProps<typeof StudentContestDashboard>> = {},
) =>
  render(
    <MemoryRouter>
      <StudentContestDashboard
        contest={contest}
        {...props}
      />
    </MemoryRouter>,
  );

const renderDashboardAtContestRoute = (
  contest: ContestDetail,
  props: Partial<ComponentProps<typeof StudentContestDashboard>> = {},
) =>
  render(
    <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1"]}>
      <Routes>
        <Route
          path="/classrooms/:classroomId/contest/:contestId"
          element={<StudentContestDashboard contest={contest} {...props} />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe("StudentContestDashboard", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(document, "visibilityState");
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });


  it("lets a classroom student start without a join step", () => {
    // No attempt record yet: the backend reports not_started for candidates,
    // and starting is what creates the record.
    renderDashboard(
      createContest({
        hasJoined: false,
        canParticipate: true,
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "not_started",
      }),
    );

    expect(screen.getByRole("region", { name: "學生競賽首頁" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "考試時間進度" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /開始作答/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /加入競賽/ })).not.toBeInTheDocument();
  });

  it("offers no entry action to someone outside the classroom", () => {
    renderDashboard(
      createContest({
        hasJoined: false,
        canParticipate: false,
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: undefined,
      }),
    );

    expect(screen.queryByRole("button", { name: /開始作答/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /加入競賽/ })).not.toBeInTheDocument();
  });

  it("shows the exam rules on the overview without extra tabs", () => {
    renderDashboard(createContest({ rules: "請勿使用手機" }));
    expect(screen.getByRole("heading", { name: "應試規則" })).toBeInTheDocument();
    expect(screen.getByText("請勿使用手機")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("does not show answer records before the participant starts", () => {
    renderDashboard(createContest());

    expect(screen.getByRole("progressbar", { name: "考試時間進度" })).toBeInTheDocument();
    // Nothing on the overview reveals how many questions the paper has before starting.
    expect(screen.queryByRole("img", { name: /已通過|已作答/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+ 題/)).not.toBeInTheDocument();
    expect(screen.getByText("尚無作答紀錄。")).toBeInTheDocument();
    expect(screen.queryByText("Two Sum")).not.toBeInTheDocument();
  });

  it("renders in-exam progress and answering action", () => {
    renderDashboard(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "in_progress",
        problems: [
          {
            id: "binding-1",
            problemId: "problem-1",
            label: "A",
            title: "Two Sum",
            score: 50,
            maxScore: 50,
            userStatus: "AC",
          },
        ],
      }),
    );

    expect(screen.getByRole("progressbar", { name: "考試時間進度" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /前往作答區/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "已通過 100%" })).toBeInTheDocument();
    expect(screen.getByText("1 / 1 題")).toBeInTheDocument();
    expect(screen.queryByText("已完成")).not.toBeInTheDocument();
    expect(screen.queryByText("已嘗試")).not.toBeInTheDocument();
  });

  it("hides check-in action after attendance is confirmed before exam start", () => {
    renderDashboardAtContestRoute(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "not_started",
        attendanceCheckEnabled: true,
        attendanceStatus: {
          attendanceRequired: true,
          checkInStatus: "photo_confirmed",
          checkOutStatus: "unavailable",
          canCheckIn: true,
          canStartExam: true,
          canCheckOut: false,
        },
      }),
    );

    expect(screen.getByRole("button", { name: /開始作答/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /重新簽到/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /前往簽到/ })).not.toBeInTheDocument();
  });

  it("sends a student without an attempt record to attendance check-in first", () => {
    renderDashboardAtContestRoute(
      createContest({
        hasJoined: false,
        canParticipate: true,
        attendanceCheckEnabled: true,
        attendanceStatus: {
          attendanceRequired: true,
          checkInStatus: "missing",
          checkOutStatus: "unavailable",
          canCheckIn: true,
          canStartExam: false,
          canCheckOut: false,
        },
      }),
    );

    expect(screen.getByRole("button", { name: /前往簽到/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /加入競賽/ })).not.toBeInTheDocument();
  });

  it("hides check-out action after check-out is confirmed", () => {
    renderDashboardAtContestRoute(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "submitted",
        allowMultipleJoins: true,
        attendanceCheckEnabled: true,
        attendanceStatus: {
          attendanceRequired: true,
          checkInStatus: "photo_confirmed",
          checkOutStatus: "photo_confirmed",
          canCheckIn: false,
          canStartExam: true,
          canCheckOut: true,
        },
      }),
    );

    expect(screen.queryByRole("button", { name: /重新簽退/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /前往簽退/ })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /下載作答證明/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /重新加入/ })).toBeInTheDocument();
  });

  it("renders in-exam paper progress from autosaved answers", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([
      {
        id: "question-1",
        groupId: "group-1",
        contestId: "contest-1",
        questionType: "short_answer",
        prompt: "Explain",
        options: [],
        explanation: "",
        score: 10,
        order: 1,
        createdAt: "2000-05-05T10:00:00.000Z",
        updatedAt: "2000-05-05T10:00:00.000Z",
      },
      {
        id: "question-2",
        groupId: "group-1",
        contestId: "contest-1",
        questionType: "single_choice",
        prompt: "Choose",
        options: ["A", "B"],
        explanation: "",
        score: 5,
        order: 2,
        createdAt: "2000-05-05T10:00:00.000Z",
        updatedAt: "2000-05-05T10:00:00.000Z",
      },
    ]);
    vi.mocked(getMyExamAnswers).mockResolvedValueOnce([
      {
        id: "answer-1",
        questionId: "question-1",
        answer: { text: "draft answer" },
        createdAt: "2000-05-05T10:10:00.000Z",
        updatedAt: "2000-05-05T10:10:00.000Z",
      },
    ]);

    renderDashboard(
      createContest({
        contestType: "paper_exam",
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "in_progress",
        examQuestionsCount: 2,
        problems: [],
      }),
    );

    expect(await screen.findByText("目前作答狀況")).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "已作答 50%" })).toBeInTheDocument();
    expect(screen.queryByText("已完成")).not.toBeInTheDocument();
    expect(screen.queryByText("已嘗試")).not.toBeInTheDocument();
    const records = within(screen.getByRole("region", { name: "作答紀錄" }));
    expect(records.getByText("已作答")).toBeInTheDocument();
    expect(records.getByText("未作答")).toBeInTheDocument();
    expect(screen.queryByText("draft answer")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /展開第/ })[0]);
    expect(screen.getByText("draft answer")).toBeInTheDocument();
    expect(screen.getByText("第 1(a) 題")).toBeInTheDocument();
    expect(screen.getByText("第 1(b) 題")).toBeInTheDocument();
    expect(getMyExamAnswers).toHaveBeenCalledWith("contest-1");
    expect(getExamResults).not.toHaveBeenCalled();
  });

  it("reports a failed answer load instead of showing every question unanswered", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([
      {
        id: "question-1",
        contestId: "contest-1",
        questionType: "short_answer",
        prompt: "Explain",
        options: [],
        explanation: "",
        score: 10,
        order: 1,
        createdAt: "2000-05-05T10:00:00.000Z",
        updatedAt: "2000-05-05T10:00:00.000Z",
      },
    ]);
    vi.mocked(getMyExamAnswers).mockRejectedValueOnce(new Error("Contest has ended."));

    renderDashboard(
      createContest({
        contestType: "paper_exam",
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2000-05-05T12:00:00.000Z",
        examStatus: "submitted",
        examQuestionsCount: 1,
        problems: [],
      }),
    );

    expect(await screen.findByText("作答紀錄暫時無法載入")).toBeInTheDocument();
    expect(screen.queryByText("未作答")).not.toBeInTheDocument();
  });

  it.each([true, false])("opens a visible report dialog from the review header (published=%s)", async (resultsPublished) => {
    const recordsTarget = document.createElement("section");
    const actionsTarget = document.createElement("header");
    document.body.append(recordsTarget, actionsTarget);
    try {
      render(
        <MemoryRouter>
          <ExamReviewSlotContext.Provider value={{
            target: recordsTarget,
            actionsTarget,
            setHasRecords: vi.fn(),
            openReview: vi.fn(),
          }}>
            <div hidden>
              <StudentContestDashboard contest={createContest({
                startTime: "2000-05-05T10:00:00.000Z",
                endTime: "2000-05-05T12:00:00.000Z",
                examStatus: "submitted",
                resultsPublished,
              })} />
            </div>
          </ExamReviewSlotContext.Provider>
        </MemoryRouter>,
      );
      await userEvent.click(within(actionsTarget).getByRole("button", {
        name: resultsPublished ? "下載成績單" : "下載作答證明",
      }));
      expect(screen.getByRole("dialog")).toBeVisible();
      expect(within(recordsTarget).getByRole("dialog")).toBeInTheDocument();
    } finally {
      recordsTarget.remove();
      actionsTarget.remove();
    }
  });

  it("renders the post-exam report with the class standing", async () => {
    renderDashboard(
      createContest({
        contestType: "paper_exam",
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2000-05-05T12:00:00.000Z",
        examStatus: "submitted",
        resultsPublished: true,
        problems: [],
      }),
    );

    expect(screen.getByText("考試成績")).toBeInTheDocument();
    expect(screen.queryByText("成績單與分數分佈")).not.toBeInTheDocument();
    expect(screen.queryByText("作答狀態")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /下載成績單/ })).toBeInTheDocument();
    // The class standing now lives on the overview next to the student's own results.
    expect(await screen.findByRole("heading", { name: "班級表現" })).toBeInTheDocument();
    expect(screen.getByText("班平均")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "成績分布" })).toBeInTheDocument();
    expect(getExamDashboardSummary).toHaveBeenCalledWith("contest-1");
  });

  it("shows the time limit without a ticking start window", () => {
    renderDashboard(createContest({
      startTime: "2000-05-05T10:00:00.000Z", individualDurationMinutes: 3,
    }));
    expect(screen.getByText("限時 3 分鐘")).toBeVisible();
    expect(screen.getByText(/開始作答後才計時/)).toBeVisible();
    expect(screen.queryByRole("progressbar", { name: "考試時間進度" })).toBeNull();
  });

  it("counts only the student's three minutes after entry", () => {
    const now = Date.now();
    renderDashboard(createContest({
      startTime: "2000-05-05T10:00:00.000Z", individualDurationMinutes: 3,
      examStatus: "in_progress", startedAt: new Date(now - 60000).toISOString(),
      deadlineAt: new Date(now + 120000).toISOString(),
    }));
    expect(screen.getByText(/剩餘作答時間 00:0[12]:/)).toBeVisible();
    expect(screen.getByText(/自動交卷時間/)).toBeVisible();
    expect(screen.queryByText(/最晚開始/)).toBeNull();
  });

  it("withholds the grade and report while an individual submission is being judged", () => {
    renderDashboard(createContest({
      contestType: "coding", individualDurationMinutes: 3, examStatus: "submitted",
      resultsPublished: false, deadlineAt: "2099-05-05T12:00:00.000Z",
      problems: [{ ...createContest().problems[0], userStatus: "judging", maxScore: 50 }],
    }));
    expect(screen.getAllByText("評測中")[0]).toBeVisible();
    expect(screen.queryByRole("img", { name: /考試成績/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /下載成績單/ })).toBeNull();
  });

  it("shows only the submitted student's score without publishing the class", () => {
    renderDashboard(createContest({
      contestType: "coding", individualDurationMinutes: 90, examStatus: "submitted",
      resultsPublished: false, deadlineAt: "2099-05-05T12:00:00.000Z",
      problems: [{ ...createContest().problems[0], userStatus: "AC", maxScore: 50 }],
    }));
    expect(screen.queryByRole("progressbar", { name: "考試時間進度" })).toBeNull();
    expect(screen.getByRole("img", { name: "考試成績 50 / 50" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /下載成績單/ })).toBeInTheDocument();
    expect(getExamDashboardSummary).not.toHaveBeenCalled();
  });

  it("shows rejoin action after submission when multiple joins are allowed", () => {
    renderDashboard(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "submitted",
        allowMultipleJoins: true,
      }),
    );

    expect(screen.getByRole("button", { name: /下載作答證明/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /重新加入/ })).toBeInTheDocument();
  });

  it("refreshes submitted contest state while the student dashboard stays open", async () => {
    vi.useFakeTimers();
    const onRefreshContest = vi.fn().mockResolvedValue(undefined);
    const submittedContest = createContest({
      startTime: "2000-05-05T10:00:00.000Z",
      endTime: "2099-05-05T12:00:00.000Z",
      examStatus: "submitted",
      allowMultipleJoins: true,
    });
    const ResetAwareDashboard = () => {
      const [contest, setContest] = useState(submittedContest);
      return (
        <StudentContestDashboard
          contest={contest}
          onRefreshContest={async () => {
            await onRefreshContest();
            setContest({
              ...contest,
              examStatus: "not_started",
              hasStarted: false,
              startedAt: undefined,
            });
          }}
        />
      );
    };

    render(
      <MemoryRouter>
        <ResetAwareDashboard />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: /下載作答證明/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /重新加入/ })).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(onRefreshContest).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: /下載作答證明/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /重新加入/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /開始作答/ })).toBeInTheDocument();
  });

  it("refreshes submitted contest state immediately when the dashboard becomes visible", async () => {
    const onRefreshContest = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });

    renderDashboard(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "submitted",
        allowMultipleJoins: true,
      }),
      { onRefreshContest },
    );

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(onRefreshContest).toHaveBeenCalledTimes(1);
  });

  it("preserves admin panel action when the action list is capped", () => {
    renderDashboard(
      createContest({
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2099-05-05T12:00:00.000Z",
        examStatus: "submitted",
        allowMultipleJoins: true,
      }),
      {
        isAdmin: true,
        onOpenAdminPanel: vi.fn(),
      },
    );

    expect(screen.getByRole("button", { name: /管理後台/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /下載作答證明/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /重新加入/ })).not.toBeInTheDocument();
  });

  it("renders published paper exam score from answer results", async () => {
    vi.mocked(getExamQuestions).mockResolvedValueOnce([
      {
        id: "question-1",
        contestId: "contest-1",
        questionType: "short_answer",
        prompt: "Current prompt",
        options: [],
        explanation: "",
        score: 10,
        order: 1,
        createdAt: "2000-05-05T10:00:00.000Z",
        updatedAt: "2000-05-05T10:00:00.000Z",
      },
    ]);
    // Raw 5 / 10 becomes 8 / 12 after score policies; the dashboard must show
    // the policy-adjusted numbers, as the PDF report does.
    vi.mocked(getExamResults).mockResolvedValueOnce({
      answers: [
        {
          id: "answer-1",
          questionId: "question-1",
          answer: { text: "answer" },
          createdAt: "2000-05-05T10:10:00.000Z",
          updatedAt: "2000-05-05T10:10:00.000Z",
          isCorrect: true, // manual grading marks any credited answer correct
          score: 5,
          effectiveScore: 8,
          effectiveMaxScore: 12,
          feedback: "Good",
          gradedByUsername: "teacher",
          gradedAt: "2000-05-05T11:00:00.000Z",
        },
      ],
      totalScore: 8,
      maxTotalScore: 12,
    });

    renderDashboard(
      createContest({
        contestType: "paper_exam",
        startTime: "2000-05-05T10:00:00.000Z",
        endTime: "2000-05-05T12:00:00.000Z",
        examStatus: "submitted",
        resultsPublished: true,
        examQuestionsCount: 1,
        problems: [],
      }),
    );

    expect(await screen.findAllByText("8.00 / 12.00")).not.toHaveLength(0);
    // A partly credited answer is not full marks, whatever isCorrect says.
    expect(screen.getByText("第 1 題，8 / 12 分").closest("li")).toHaveAttribute("data-state", "partial");
    expect(screen.queryByText("Good")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /展開第/ })[0]);
    expect(screen.queryByText("批改者：teacher")).not.toBeInTheDocument();
    expect(screen.queryByText(/5\.00 \/ 10\.00/)).not.toBeInTheDocument();
    // The published score is marked in red pen next to the title, after score policies.
    expect(screen.getByRole("img", { name: "考試成績 8 / 12" })).toBeInTheDocument();
    expect(screen.getByText("Good")).toBeInTheDocument();
    expect(screen.getByText("Current prompt")).toBeInTheDocument();
    expect(screen.getByText("作答紀錄與成績")).toBeInTheDocument();
    expect(screen.queryByText("相關頁面")).not.toBeInTheDocument();
  });
});
