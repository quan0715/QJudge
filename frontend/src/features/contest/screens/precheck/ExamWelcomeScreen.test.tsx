import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamWelcomeScreen from "./ExamWelcomeScreen";

const mocks = vi.hoisted(() => ({
  contest: {
    id: "contest-1",
    name: "期中考",
    contestType: "paper_exam",
    cheatDetectionEnabled: false,
    examStatus: "not_started",
    allowMultipleJoins: false,
    boundClassroomId: "room-1",
  },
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
  useTheme: () => ({ theme: "white", preference: "light", setPreference: vi.fn() }),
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
    mocks.contest.cheatDetectionEnabled = false;
    mocks.contest.examStatus = "not_started";
    mocks.enterExamUseCase.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("runs ExamStartSequence and navigates to /exam-preview/solve without calling enterExamUseCase when non-proctored", async () => {
    renderWelcome(true);

    expect(screen.getByRole("heading", { name: "期中考" })).toBeVisible();
    expect(screen.getByRole("button", { name: "language.title" })).toBeVisible();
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
