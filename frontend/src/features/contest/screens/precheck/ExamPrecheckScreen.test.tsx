import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExamPrecheckScreen from "./ExamPrecheckScreen";

// The screen re-runs effects when these change identity, so keep them stable.
const mocks = vi.hoisted(() => ({
  startSession: vi.fn(async () => true),
  navigate: vi.fn(),
  clearError: vi.fn(),
  fullscreen: true,
  failCameraOnce: false,
  refresh: vi.fn(),
  contest: {
    id: "contest-1",
    contestType: "paper_exam",
    cheatDetectionEnabled: true,
    examStatus: "not_started",
    allowMultipleJoins: false,
    attendanceStatus: undefined as { attendanceRequired: boolean; checkInStatus: string; canCheckIn?: boolean } | undefined,
    boundClassroomId: "room-1",
  },
  config: { webcamRequired: false },
  params: { classroomId: "room-1" },
}));

// The global mock hands out a new `t` per render, which loops this screen's effects.
vi.mock("react-i18next", () => {
  const t = (key: string, defaultOrOptions?: unknown) =>
    typeof defaultOrOptions === "string" ? defaultOrOptions : key;
  const value = { t, i18n: { language: "zh-TW" } };
  return {
    initReactI18next: { type: "3rdParty", init: () => {} },
    useTranslation: () => value,
  };
});

vi.mock("@/shared/contexts/ContentLanguageContext", () => ({ useContentLanguage: () => ({ contentLanguage: "zh-TW", setContentLanguage: vi.fn() }) }));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
  useParams: () => mocks.params,
}));

// Like the real hook: a new `startSession` on every render, and starting re-renders.
vi.mock("@/features/contest/hooks/useExamSessionFlow", async () => {
  const { useState } = await import("react");
  return {
    useExamSessionFlow: () => {
      const [, setLoading] = useState(false);
      return {
        contestId: "contest-1",
        contest: mocks.contest,
        loading: false,
        error: null,
        clearError: mocks.clearError,
        refreshContest: mocks.refresh,
        startSession: async (payload: unknown) => {
          setLoading(true);
          const started = await mocks.startSession(payload);
          setLoading(false);
          return started;
        },
      };
    },
  };
});

vi.mock("@/infrastructure/browser/fullscreen", () => ({
  isFullscreen: () => mocks.fullscreen,
  requestFullscreen: async () => true,
}));

vi.mock("./precheckEnvironment", async (importActual) => ({
  ...(await importActual<typeof import("./precheckEnvironment")>()),
  runStartPreflightValidation: async () => ({ failure: null, observation: { fullscreen: true } }),
  runEnvChecks: async ({
    checkId,
    setEnvChecks,
    setEnvTestRunning,
  }: {
    checkId: string;
    setEnvChecks: (fn: (items: { id: string; status: string }[]) => unknown) => void;
    setEnvTestRunning: (running: boolean) => void;
  }) => {
    const failed = checkId === "webcam" && mocks.failCameraOnce;
    if (failed) mocks.failCameraOnce = false;
    setEnvChecks(items => items.map(item => item.id === checkId ? { ...item, status: failed ? "fail" : "pass" } : item));
    setEnvTestRunning(false);
  },
}));

vi.mock("@/features/contest/hooks/useContestAnticheatConfig", () => ({
  useContestAnticheatConfig: () => ({
    config: mocks.config,
    refresh: mocks.refresh,
  }),
}));

const openEnvironmentStep = () => {
  fireEvent.click(screen.getByTestId("precheck-step1-next-btn"));
};

describe("ExamPrecheckScreen on a browser that cannot share its screen", () => {
  beforeEach(() => {
    mocks.startSession.mockReset();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn() } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("tells the student to use a computer and offers no way to start", () => {
    render(<ExamPrecheckScreen />);

    openEnvironmentStep();

    expect(
      screen.getByText("嚴格考試模式需使用電腦瀏覽器（必須能分享螢幕）。請改用電腦重新進入。"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("precheck-step2-primary-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("precheck-confirm-start-btn")).not.toBeInTheDocument();
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("lets a browser that can share its screen run the environment check", () => {
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
    });
    render(<ExamPrecheckScreen />);

    openEnvironmentStep();

    expect(screen.getByTestId("precheck-step2-primary-btn")).toBeInTheDocument();
    expect(
      screen.queryByText("嚴格考試模式需使用電腦瀏覽器（必須能分享螢幕）。請改用電腦重新進入。"),
    ).not.toBeInTheDocument();
  });
});

describe("ExamPrecheckScreen starting the exam", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.startSession.mockClear();
    mocks.navigate.mockClear();
    // The real request takes a while, and the screen re-renders meanwhile.
    mocks.startSession.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(true), 500)),
    );
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
    });
  });

  afterEach(() => {
    mocks.startSession.mockImplementation(async () => true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const checkDevice = async (id: string) => {
    const button = screen.getByTestId("precheck-step2-primary-btn");
    expect(button).toHaveTextContent(`precheck.actions.${id}`);
    await act(async () => { fireEvent.click(button); });
  };

  const confirm = async () => {
    fireEvent.click(screen.getByTestId("precheck-step2-next-btn"));
    await act(async () => { fireEvent.click(screen.getByTestId("precheck-confirm-start-btn")); });
    expect(screen.getByRole("heading", { name: "precheck.display.preparing" })).toBeVisible();
    const requestsBeforeTour = mocks.startSession.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(mocks.startSession).toHaveBeenCalledTimes(requestsBeforeTour);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "precheck.tour.skip" })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  };

  afterEach(() => {
    mocks.config.webcamRequired = false;
    mocks.contest.examStatus = "not_started";
    mocks.contest.attendanceStatus = undefined;
    mocks.fullscreen = true;
  });

  it("withdraws a passed check when the student leaves fullscreen before starting", async () => {
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    for (const id of ["graphics", "singleMonitor", "shareScreen", "fullscreen", "interaction"]) {
      await checkDevice(id);
    }
    expect(screen.getByTestId("precheck-step2-next-btn")).toBeEnabled();
    mocks.fullscreen = false;
    act(() => document.dispatchEvent(new Event("fullscreenchange")));
    expect(screen.getByTestId("precheck-step2-primary-btn")).toHaveTextContent("precheck.actions.fullscreen");
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("retries camera alone and recovers fullscreen after a successful start without starting twice", async () => {
    mocks.config.webcamRequired = true;
    mocks.failCameraOnce = true;
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    for (const id of ["graphics", "singleMonitor", "shareScreen", "webcam", "webcam", "fullscreen", "interaction"]) {
      await checkDevice(id);
    }
    mocks.fullscreen = false;
    await confirm();
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).not.toHaveBeenCalled();
    mocks.fullscreen = true;
    await checkDevice("fullscreen");
    await checkDevice("interaction");
    await confirm();
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
  });

  it("opens devices directly for a paused exam", () => {
    mocks.contest.examStatus = "paused";
    render(<ExamPrecheckScreen />);
    expect(screen.getByTestId("precheck-step2-primary-btn")).toBeEnabled();
  });

  it("opens scanning directly for an eligible student", () => {
    mocks.contest.examStatus = "not_started";
    mocks.contest.attendanceStatus = { attendanceRequired: true, checkInStatus: "missing", canCheckIn: true };
    render(<ExamPrecheckScreen />);
    fireEvent.click(screen.getByRole("button", { name: "studentDashboard.attendance.checkIn" }));
    expect(mocks.navigate).toHaveBeenCalledWith("/classrooms/room-1/contest/contest-1/attendance/scan?purpose=check_in");
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("returns a paused student who cannot scan to the overview", () => {
    mocks.contest.examStatus = "paused";
    mocks.contest.attendanceStatus = { attendanceRequired: true, checkInStatus: "pending" };
    render(<ExamPrecheckScreen />);
    fireEvent.click(screen.getByRole("button", { name: "precheck.overviewLink" }));
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

});

describe("ExamPrecheckScreen keeps the checklist short", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
    });
  });

  afterEach(() => {
    mocks.config.webcamRequired = false;
    vi.unstubAllGlobals();
  });

  const rows = (container: HTMLElement) => container.querySelectorAll("[class*=\"checkLabelRow\"]").length;

  it("shows eligibility only when blocked, then lists four device rows", () => {
    const { container } = render(<ExamPrecheckScreen />);
    expect(rows(container)).toBe(0);

    fireEvent.click(screen.getByTestId("precheck-step1-next-btn"));

    expect(rows(container)).toBe(4);
  });

  it("adds a fifth row when the contest requires a webcam", () => {
    mocks.config.webcamRequired = true;
    const { container } = render(<ExamPrecheckScreen />);

    fireEvent.click(screen.getByTestId("precheck-step1-next-btn"));

    expect(rows(container)).toBe(5);
  });

  it("keeps the exam instructions to three points", async () => {
    render(<ExamPrecheckScreen />);

    const points = screen.getByText("precheck.instruction.title").parentElement!.querySelectorAll("li");
    expect(points).toHaveLength(3);
  });
});

describe("ExamPrecheckScreen in preview mode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.startSession.mockClear();
    mocks.navigate.mockClear();
    mocks.contest.examStatus = "not_started";
    mocks.contest.attendanceStatus = { attendanceRequired: true, checkInStatus: "pending" };
    mocks.fullscreen = true;
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
    });
  });

  afterEach(() => {
    mocks.contest.examStatus = "not_started";
    mocks.contest.attendanceStatus = undefined;
    mocks.fullscreen = true;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("checks the webcam the exam's own settings ask for, so a teacher sees an unsaved change", async () => {
    mocks.config.webcamRequired = false;
    (mocks.contest as { webcamRequired?: boolean }).webcamRequired = true;
    render(<ExamPrecheckScreen preview />);
    fireEvent.click(screen.getByTestId("precheck-step1-next-btn"));
    const seen: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      const btn = screen.queryByTestId("precheck-step2-primary-btn");
      if (!btn) break;
      seen.push(btn.textContent ?? "");
      await act(async () => {
        fireEvent.click(btn);
      });
    }
    expect(seen).toContain("precheck.actions.webcam");
    delete (mocks.contest as { webcamRequired?: boolean }).webcamRequired;
  });

  it("passes eligibility for teacher/un-enrolled contest and navigates to /exam-preview/solve without startSession", async () => {
    render(<ExamPrecheckScreen preview />);

    fireEvent.click(screen.getByTestId("precheck-step1-next-btn"));
    for (const id of ["graphics", "singleMonitor", "shareScreen", "fullscreen", "interaction"]) {
      const btn = screen.getByTestId("precheck-step2-primary-btn");
      expect(btn).toHaveTextContent(`precheck.actions.${id}`);
      await act(async () => {
        fireEvent.click(btn);
      });
    }

    fireEvent.click(screen.getByTestId("precheck-step2-next-btn"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("precheck-confirm-start-btn"));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "precheck.tour.skip" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(mocks.startSession).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith(
      "/classrooms/room-1/contest/contest-1/exam-preview/solve",
      { replace: true },
    );
  });
});
