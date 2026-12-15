import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamWelcomeScreen from "./ExamWelcomeScreen";

const mocks = vi.hoisted(() => ({
  contest: {
    id: "contest-1",
    name: "期中考",
    startTime: "2026-12-16T09:00:00",
    endTime: "2026-12-16T10:30:00",
    individualDurationMinutes: 90 as number | null,
    contestType: "paper_exam",
    cheatDetectionEnabled: false,
    examStatus: "not_started",
    allowMultipleJoins: false,
    boundClassroomIcon: null as string | null,
    boundClassroomId: "room-1",
    boundClassroomName: "程式設計" as string | null,
  },
  theme: { theme: "white", preference: "system", setPreference: vi.fn() },
  enterExamUseCase: vi.fn(async () => ({
    success: true,
    status: "started",
    navigateTo: "/classrooms/room-1/contest/contest-1/solve",
  })),
}));

vi.mock("../../contexts/ContestContext", () => ({
  useContest: () => ({ contest: mocks.contest, loading: false }),
}));

vi.mock("@/core/usecases/exam/enterExam.usecase", () => ({
  enterExamUseCase: mocks.enterExamUseCase,
}));

vi.mock("@/shared/contexts/ContentLanguageContext", () => ({
  useContentLanguage: () => ({ contentLanguage: "zh-TW", setContentLanguage: vi.fn() }),
}));

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => mocks.theme,
}));

vi.mock("./ExamStartSequence", () => ({
  ExamStartSequence: ({ onStart }: { onStart: () => void }) => (
    <div data-testid="exam-start-sequence">
      <button type="button" onClick={onStart}>
        complete-sequence
      </button>
    </div>
  ),
}));

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderWelcome = (preview: boolean) =>
  render(
    <MemoryRouter initialEntries={["/classrooms/room-1/contest/contest-1/exam-welcome"]}>
      <Routes>
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-welcome"
          element={<ExamWelcomeScreen preview={preview} />}
        />
        <Route path="/classrooms/:classroomId/contest/:contestId/exam-preview/precheck" element={<Where />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/exam-preview/solve" element={<Where />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Where />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("ExamWelcomeScreen", () => {
  beforeEach(() => {
    mocks.theme.theme = "white";
    mocks.contest.boundClassroomIcon = null;
    mocks.contest.contestType = "paper_exam";
    mocks.contest.individualDurationMinutes = 90;
    mocks.contest.boundClassroomName = "程式設計";
    mocks.contest.cheatDetectionEnabled = false;
    mocks.contest.examStatus = "not_started";
    mocks.enterExamUseCase.mockClear();
  });

  it("uses the classroom subject and a text-only written exam label", () => {
    mocks.contest.boundClassroomName = "資料結構與演算法 A 班";
    renderWelcome(false);
    expect(screen.getByText("資料結構與演算法 A 班").querySelector("svg")).toHaveAttribute("data-glyph", "structure");
    expect(screen.getByText("dashboard.writtenExam").querySelector("svg")).toBeNull();
  });

  it("prefers the selected classroom icon and identifies coding exams", () => {
    mocks.contest.boundClassroomIcon = "database";
    mocks.contest.contestType = "coding";
    renderWelcome(false);
    expect(screen.getByText("程式設計").querySelector("svg")).toHaveAttribute("data-glyph", "database");
    expect(screen.getByText("dashboard.codingExam")).toBeVisible();
  });

  it("shows only the allotted minutes for an individual exam", () => {
    renderWelcome(false);
    expect(screen.getByText("dashboard.answerTime 90 studentWorkspace.overview.info.minutes")).toBeVisible();
    expect(screen.queryByText(/09:00|10:30|individual.duration/)).toBeNull();
  });

  it("shows only the clock range for a same-day scheduled exam", () => {
    mocks.contest.individualDurationMinutes = null;
    renderWelcome(true);
    expect(screen.getByText("dashboard.answerTime 09:00–10:30")).toBeVisible();
  });

  it("omits the greeting when the classroom name is unavailable", () => {
    mocks.contest.boundClassroomName = null;
    renderWelcome(false);
    expect(screen.queryByText("precheck.welcome")).toBeNull();
    expect(screen.getByRole("heading", { name: "期中考" }).previousElementSibling).toBeNull();
  });

  it.each([["white", "switchToDark", "dark"], ["g100", "switchToLight", "light"]])(
    "switches from inherited %s directly to the opposite theme",
    (theme, action, expected) => {
      mocks.theme.theme = theme;
      renderWelcome(false);
      expect(screen.getByText("程式設計")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "theme." + action }));
      expect(mocks.theme.setPreference).toHaveBeenCalledWith(expected);
    },
  );

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("runs ExamStartSequence and navigates to /exam-preview/solve without calling enterExamUseCase when non-proctored", async () => {
    renderWelcome(true);

    expect(screen.getByRole("heading", { name: "期中考" })).toBeVisible();
    expect(screen.getByRole("button", { name: "language.title" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "precheck.tour.watch" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "precheck.begin" }));
    expect(screen.getByTestId("exam-start-sequence")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "complete-sequence" }));
    });

    expect(mocks.enterExamUseCase).not.toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/room-1/contest/contest-1/exam-preview/solve",
    );
  });

  it("navigates directly to /exam-preview/precheck without calling enterExamUseCase when proctored", async () => {
    mocks.contest.cheatDetectionEnabled = true;
    mocks.contest.examStatus = "submitted";
    renderWelcome(true);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "precheck.prepare" }));
    });

    expect(mocks.enterExamUseCase).not.toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/room-1/contest/contest-1/exam-preview/precheck",
    );
  });

  it("calls enterExamUseCase in normal student mode", async () => {
    renderWelcome(false);

    fireEvent.click(screen.getByRole("button", { name: "precheck.begin" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "complete-sequence" }));
    });

    expect(mocks.enterExamUseCase).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/room-1/contest/contest-1/solve",
    );
  });
});
