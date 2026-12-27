import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { peekPrecheckScreenShareHandoff, setPrecheckScreenShareHandoff, clearPrecheckScreenShareHandoff } from "../../anticheat/screenShareHandoffStore";
import { peekPrecheckWebcamHandoff, setPrecheckWebcamHandoff, clearPrecheckWebcamHandoff } from "../../anticheat/webcamHandoffStore";
import ExamPrecheckScreen from "./ExamPrecheckScreen";

// The screen re-runs effects when these change identity, so keep them stable.
const mocks = vi.hoisted(() => ({
  startSession: vi.fn<(payload: unknown) => Promise<boolean>>(async () => true),
  navigate: vi.fn(),
  clearError: vi.fn(),
  fullscreen: true,
  failCameraOnce: false,
  refresh: vi.fn(),
  contest: {
    id: "contest-1",
    contestType: "paper_exam",
    examQuestionsCount: 23,
    name: "資料結構期中考",
    rules: "請獨立作答。",
    startTime: "2026-12-15T10:00:00Z",
    endTime: "2026-12-22T10:00:00Z",
    individualDurationMinutes: 90 as number | null,
    cheatDetectionEnabled: true,
    examStatus: "not_started",
    allowMultipleJoins: false,
    attendanceStatus: undefined as { attendanceRequired: boolean; checkInStatus: string; canCheckIn?: boolean } | undefined,
    boundClassroomId: "room-1",
  },
  config: { webcamRequired: false },
  params: { classroomId: "room-1" },
}));

vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({
  default: ({ children }: { children: string }) => <p>{children}</p>,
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

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { username: "student", email: "student@example.com", profile: { display_name: "測試考生" } } }),
}));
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

vi.mock("@/features/contest/detectors/graphicsEnvironmentCheck", () => ({
  checkGraphicsEnvironment: () => ({ failure: null }),
}));

vi.mock("./precheckEnvironment", async (importActual) => ({
  ...(await importActual<typeof import("./precheckEnvironment")>()),
  runStartPreflightValidation: async () => ({ failure: null, checkedAt: 1785000000000, observation: { fullscreen: true } }),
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
    if (checkId === "shareScreen" && !peekPrecheckScreenShareHandoff()) setPrecheckScreenShareHandoff(capture().media);
    if (checkId === "webcam" && !failed && !peekPrecheckWebcamHandoff()) setPrecheckWebcamHandoff(capture().media);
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

const capture = () => {
  const track = Object.assign(new EventTarget(), { readyState: "live", stop: vi.fn() });
  const media = { active: true, getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
  return { media, track };
};

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
  vi.mocked(document.hasFocus).mockRestore();
  clearPrecheckScreenShareHandoff(true);
  clearPrecheckWebcamHandoff(true);
});

const openContestInfo = () => {
  fireEvent.click(screen.getByTestId("precheck-monitoring-consent"));
  fireEvent.click(screen.getByTestId("precheck-identity-next-btn"));
};

const openReview = () => {
  expect(screen.queryByTestId("precheck-confirm-start-btn")).toBeNull();
  fireEvent.click(screen.getByTestId("precheck-environment-next-btn"));
  expect(screen.getByRole("heading", { name: "precheck.steps.confirm" })).toBeVisible();
};

const openEnvironmentStep = () => {
  openContestInfo();
  fireEvent.click(screen.getByRole("checkbox", { name: "precheck.rulesConsent" }));
  fireEvent.pointerDown(screen.getByTestId("precheck-rules-next-btn"));
  fireEvent.click(screen.getByTestId("precheck-rules-next-btn"));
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
    expect(screen.queryByTestId("precheck-environment-primary-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("precheck-confirm-start-btn")).not.toBeInTheDocument();
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("lets a browser that can share its screen run the environment check", () => {
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
    });
    render(<ExamPrecheckScreen />);

    openEnvironmentStep();

    expect(screen.getByTestId("precheck-environment-primary-btn")).toBeInTheDocument();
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
    const button = screen.getByTestId("precheck-environment-primary-btn");
    expect(button).toHaveTextContent(`precheck.actions.${id}`);
    fireEvent.pointerDown(button);
    await act(async () => { fireEvent.click(button); });
  };

  const confirm = async (continuing = false) => {
    openReview();
    expect(screen.queryByRole("button", { name: "precheck.tour.watch" })).toBeNull();
    expect(screen.getByTestId("precheck-confirm-start-btn")).toHaveTextContent(
      continuing ? "precheck.resume" : "precheck.startExam",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId("precheck-confirm-start-btn")); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "precheck.display.preparing" })).toBeVisible();
    const starts = mocks.startSession.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(mocks.startSession).toHaveBeenCalledTimes(starts);
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  };

  afterEach(() => {
    mocks.config.webcamRequired = false;
    mocks.contest.examStatus = "not_started";
    mocks.contest.attendanceStatus = undefined;
    mocks.fullscreen = true;
  });

  it("advances through passive checks without opening capture prompts", async () => {
    const details = vi.fn().mockResolvedValue({ screens: [{}] });
    vi.stubGlobal("getScreenDetails", details);
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() },
      permissions: { query: async () => ({ state: "granted" }) },
    });
    render(<ExamPrecheckScreen />);
    expect(screen.getByText("precheck.technicalSupport")).toBeVisible();
    openEnvironmentStep();
    await act(async () => { await Promise.resolve(); });
    expect(details).toHaveBeenCalledOnce();
    expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.shareScreen");
    expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("keeps the grouped row failed until interaction is verified, without starting capture", async () => {
    const { container } = render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    await checkDevice("singleMonitor");
    expect(container.querySelector("[data-check-state]")).toHaveAttribute("data-check-state", "error");
    expect(screen.getByText("precheck.environment.errors.focusFailed")).toBeVisible();
    expect(screen.queryByTestId("precheck-environment-next-btn")).toBeNull();
    expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
    vi.mocked(document.hasFocus).mockReturnValue(true);
    await checkDevice("interaction");
    expect(container.querySelector("[data-check-state]")).toHaveAttribute("data-check-state", "success");
    expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.shareScreen");
  });

  it("previews approved streams and detaches without stopping the exam tracks", async () => {
    mocks.config.webcamRequired = true;
    const share = capture();
    const camera = capture();
    const { container, unmount } = render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    try {
      await checkDevice("singleMonitor");
      expect(container.querySelector("video")).toBeNull();
      const states = Array.from(container.querySelectorAll("[data-check-state]"), row => row.getAttribute("data-check-state"));
      expect(states).toEqual(["success", "pending", "pending", "pending"]);
      setPrecheckScreenShareHandoff(share.media);
      await checkDevice("shareScreen");
      setPrecheckWebcamHandoff(camera.media);
      await checkDevice("webcam");
      const [display, webcam] = container.querySelectorAll("video");
      expect(display.srcObject).toBe(share.media);
      expect(display).toBeVisible();
      expect(webcam).toBeVisible();
      expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
      expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
      await checkDevice("fullscreen");
      openReview();
      expect(container.querySelectorAll("video")).toHaveLength(2);
      expect(screen.getByText("precheck.cameraSource")).toBeVisible();
      expect(screen.getByText("precheck.screenSource")).toBeVisible();
      act(() => { camera.track.dispatchEvent(new Event("ended")); });
      expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.webcam");
      expect(container.querySelectorAll("video")).toHaveLength(1);
      unmount();
      expect(display.srcObject).toBeNull();
      expect(webcam.srcObject).toBeNull();
      expect(share.track.stop).not.toHaveBeenCalled();
      expect(camera.track.stop).toHaveBeenCalledOnce();
    } finally {
      clearPrecheckScreenShareHandoff(true);
      clearPrecheckWebcamHandoff(true);
    }
  });

  it("replaces Start exam with Share screen if screen sharing stops", async () => {
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    await checkDevice("singleMonitor");
    const track = Object.assign(new EventTarget(), { readyState: "live", stop: vi.fn() });
    setPrecheckScreenShareHandoff({ active: true, getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream);
    for (const id of ["shareScreen", "fullscreen"]) await checkDevice(id);
    expect(screen.queryByText("precheck.ready")).toBeNull();
    expect(screen.queryByText("examEditor.questionCount")).toBeNull();
    expect(screen.getByRole("heading", { name: "precheck.steps.environment" })).toBeVisible();
    expect(mocks.startSession).not.toHaveBeenCalled();
    openReview();
    expect(screen.getByTestId("precheck-confirm-start-btn")).toBeEnabled();
    expect(screen.getByText("student@example.com")).toBeVisible();
    expect(screen.getByText("examWorkspace.publish.name").nextElementSibling).toHaveTextContent("資料結構期中考");
    expect(screen.getByText("common:preferences.email").nextElementSibling).toHaveTextContent("student@example.com");
    expect(screen.getByText("precheck.candidate").nextElementSibling).toHaveTextContent("測試考生 @student");
    expect(screen.getByText("dashboard.answerTime", { selector: "dt" }).nextElementSibling)
      .toHaveTextContent("90 studentWorkspace.overview.info.minutes");
    expect(screen.getByText("examWorkspace.publish.questions").nextElementSibling).toHaveTextContent("examEditor.questionCount");
    expect(screen.queryByText("precheck.sharingTitle")).toBeNull();
    expect(screen.queryByText("precheck.rulesTitle")).toBeNull();
    expect(screen.queryByText("precheck.accepted")).toBeNull();
    expect(screen.getByText("precheck.screenSource")).toBeVisible();
    expect(screen.queryByText("precheck.cameraSource")).toBeNull();
    expect(mocks.startSession).not.toHaveBeenCalled();
    act(() => { track.dispatchEvent(new Event("ended")); });
    expect(screen.getByText("precheck.environment.errors.sharingInterrupted")).toBeVisible();
    expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.shareScreen");
    expect(screen.queryByTestId("precheck-confirm-start-btn")).toBeNull();
  });

  it("withdraws a passed check when the student leaves fullscreen before starting", async () => {
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    for (const id of ["singleMonitor", "shareScreen", "fullscreen"]) {
      await checkDevice(id);
    }
    openReview();
    expect(screen.getByTestId("precheck-confirm-start-btn")).toBeEnabled();
    mocks.fullscreen = false;
    act(() => document.dispatchEvent(new Event("fullscreenchange")));
    expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.fullscreen");
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("retries camera alone and recovers fullscreen after a successful start without starting twice", async () => {
    mocks.config.webcamRequired = true;
    mocks.failCameraOnce = true;
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    for (const id of ["singleMonitor", "shareScreen", "webcam", "webcam", "fullscreen"]) {
      await checkDevice(id);
    }
    mocks.fullscreen = false;
    await confirm();
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(mocks.startSession).toHaveBeenCalledWith(expect.objectContaining({
      precheck_client_occurred_at_ms: 1785000000000,
    }));
    expect(mocks.navigate).not.toHaveBeenCalled();
    mocks.fullscreen = true;
    await checkDevice("fullscreen");
    await confirm(true);
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
  });

  it("stops sharing when consent is withdrawn and requires fresh device checks", async () => {
    render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    for (const id of ["singleMonitor", "shareScreen"]) await checkDevice(id);
    const track = peekPrecheckScreenShareHandoff()?.getVideoTracks()[0];
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole("button", { name: "common:button.previous" }));
    fireEvent.click(screen.getByTestId("precheck-monitoring-consent"));
    expect(track?.stop).toHaveBeenCalledOnce();
    expect(screen.getByTestId("precheck-identity-next-btn")).toBeDisabled();
    openContestInfo();
    fireEvent.click(screen.getByTestId("precheck-rules-next-btn"));
    expect(screen.getByTestId("precheck-environment-primary-btn")).toHaveTextContent("precheck.actions.singleMonitor");
  });

  it("opens devices directly for a paused exam without claiming new consent", async () => {
    mocks.contest.examStatus = "paused";
    render(<ExamPrecheckScreen />);
    expect(screen.getByTestId("precheck-environment-primary-btn")).toBeEnabled();
    for (const id of ["singleMonitor", "shareScreen", "fullscreen"]) await checkDevice(id);
    openReview();
    expect(screen.queryByText("precheck.accepted")).toBeNull();
    expect(screen.getByTestId("precheck-confirm-start-btn")).toHaveTextContent("precheck.resume");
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

  const rows = (container: HTMLElement) => container.querySelectorAll("[data-check-state]").length;

  it("requires agreement before checking devices and lets the student withdraw it", () => {
    render(<ExamPrecheckScreen />);
    expect(screen.getByText("@student")).toBeVisible();
    expect(screen.getByText("測試考生")).toBeVisible();
    expect(screen.getByText("student@example.com")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "precheck.sharingConsent" })).not.toBeChecked();
    expect(screen.getByTestId("precheck-identity-next-btn")).toBeDisabled();
    openContestInfo();
    const next = screen.getByTestId("precheck-rules-next-btn");
    const consent = screen.getByRole("checkbox", { name: "precheck.rulesConsent" });
    expect(consent).not.toBeChecked();
    expect(next).toBeDisabled();
    fireEvent.click(consent);
    expect(next).toBeEnabled();
    fireEvent.click(consent);
    expect(next).toBeDisabled();
    expect(screen.queryByTestId("precheck-environment-primary-btn")).not.toBeInTheDocument();
  });

  it("only requests consent for the proctoring instructions when the teacher has no rules", () => {
    const rules = mocks.contest.rules;
    try {
      mocks.contest.rules = " ";
      render(<ExamPrecheckScreen />);
      openContestInfo();
      expect(screen.queryByText("precheck.contestRules")).toBeNull();
      expect(screen.getByRole("heading", { name: "precheck.proctoring" })).toBeVisible();
      expect(screen.queryByText("precheck.steps.rules")).toBeNull();
      expect(screen.getByText("precheck.monitoringRule")).toBeVisible();
      expect(screen.getByRole("checkbox", { name: "precheck.proctoringConsent" })).not.toBeChecked();
    } finally {
      mocks.contest.rules = rules;
    }
  });

  it("requires both agreements again if the exam adds camera monitoring", () => {
    const { rerender } = render(<ExamPrecheckScreen />);
    openEnvironmentStep();
    mocks.config.webcamRequired = true;
    rerender(<ExamPrecheckScreen />);
    expect(screen.getByTestId("precheck-monitoring-consent")).not.toBeChecked();
    openContestInfo();
    expect(screen.getByTestId("precheck-rules-consent")).not.toBeChecked();
    expect(screen.getByText("請獨立作答。")).toBeVisible();
  });

  it("shows eligibility only when blocked, then lists three device rows", () => {
    const { container } = render(<ExamPrecheckScreen />);
    expect(rows(container)).toBe(0);

    openEnvironmentStep();

    expect(rows(container)).toBe(3);
    expect(screen.getByText("precheck.environment.checks.graphics")).toBeVisible();
    expect(screen.queryByText("precheck.environment.checks.monitor")).toBeNull();
    expect(screen.queryByText("precheck.environment.checks.interaction")).toBeNull();
  });

  it("adds a fourth row when the contest requires a webcam", () => {
    mocks.config.webcamRequired = true;
    const { container } = render(<ExamPrecheckScreen />);

    openEnvironmentStep();

    expect(rows(container)).toBe(4);
  });

  it("shows only duration for an individual exam, then separates rules and consent", () => {
    render(<ExamPrecheckScreen />);
    expect(screen.getByText("student@example.com")).toBeVisible();
    expect(screen.getByText("資料結構期中考")).toBeVisible();
    expect(screen.getByText("precheck.sharingNotice")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("資料結構期中考");
    expect(screen.getByText("dashboard.answerTime").closest("dt")?.nextElementSibling)
      .toHaveTextContent("90 studentWorkspace.overview.info.minutes");
    openContestInfo();
    expect(screen.queryByText("individual.opens")).toBeNull();
    expect(screen.queryByText("individual.lastStart")).toBeNull();
    expect(screen.queryByText("precheck.answerDeadline")).toBeNull();
    expect(screen.getByText("dashboard.answerTime")).toBeVisible();
    expect(screen.getByText(/90 studentWorkspace.overview.info.minutes/)).toBeVisible();
    expect(screen.getByText("studentWorkspace.overview.info.paper")).toBeVisible();
    expect(screen.queryByText("examEditor.questionCount")).toBeNull();
    expect(screen.queryByText("student@example.com")).toBeNull();
    expect(screen.getByText("precheck.monitoringRule")).toBeVisible();
    expect(screen.getByRole("checkbox")).toBeVisible();
    expect(screen.queryByRole("button", { name: "precheck.tour.watch" })).toBeNull();
    for (const key of ["workspace.overview.conditions.fullscreen", "workspace.overview.conditions.rejoin", "individual.timing"]) {
      expect(screen.queryByText(key)).toBeNull();
    }
  });

  it("shows a single answering window with both dates for a multi-day scheduled exam", () => {
    mocks.contest.individualDurationMinutes = null;
    try {
      render(<ExamPrecheckScreen />);
      openContestInfo();
      expect(screen.queryByText("individual.opens")).toBeNull();
      expect(screen.queryByText("precheck.answerDeadline")).toBeNull();
      expect(screen.getByText("dashboard.answerTime").closest("dt")?.nextElementSibling)
        .toHaveTextContent(/12\/\d+.*\d{2}:\d{2}–12\/\d+.*\d{2}:\d{2}/);
      fireEvent.click(screen.getByRole("button", { name: "common:button.previous" }));
      expect(screen.getByText("資料結構期中考")).toBeVisible();
    } finally {
      mocks.contest.individualDurationMinutes = 90;
    }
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
    openEnvironmentStep();
    const seen: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      const btn = screen.queryByTestId("precheck-environment-primary-btn");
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

    openEnvironmentStep();
    for (const id of ["singleMonitor", "shareScreen", "fullscreen"]) {
      const btn = screen.getByTestId("precheck-environment-primary-btn");
      expect(btn).toHaveTextContent(`precheck.actions.${id}`);
      await act(async () => {
        fireEvent.click(btn);
      });
    }

    openReview();
    await act(async () => {
      fireEvent.click(screen.getByTestId("precheck-confirm-start-btn"));
    });

    expect(mocks.navigate).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
    expect(mocks.startSession).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith(
      "/classrooms/room-1/contest/contest-1/exam-preview/solve",
      { replace: true },
    );
  });
});
