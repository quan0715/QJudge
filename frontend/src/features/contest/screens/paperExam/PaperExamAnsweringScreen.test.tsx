import "fake-indexeddb/auto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SUBMIT_UPLOAD_WAIT_MS } from "@/features/contest/anticheat/integrity/flushUploadsForSubmit";
import PaperExamAnsweringScreen from "./PaperExamAnsweringScreen";
import { IntegrityUploadProvider } from "../../contexts/IntegrityUploadProvider";
import { useIntegrityUploadOwner } from "../../contexts/IntegrityUploadContext";
import { OpfsEvidenceStore } from "@/infrastructure/browser/integrity/opfsEvidenceStore";
import type { ExamRuntimeState } from "@/core/entities/contest.entity";

import { useExamHandIn } from "../../components/workspace/ExamHandIn";
import { ExamHandInProvider } from "../../components/workspace/ExamHandInProvider";
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({showToast:vi.fn()}) }));
function Trigger() {
  const { open, available } = useExamHandIn();
  return <button disabled={!available} onClick={open}>Hand in</button>;
}
function Workspace() {
  return <ExamHandInProvider fallback={null}><Trigger /><PaperExamAnsweringScreen /></ExamHandInProvider>;
}
function setup(review = false) {
  render(<MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve" + (review ? "?review=1" : "")]}>
    <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Workspace />} /></Routes>
  </MemoryRouter>);
}
const mocks = vi.hoisted(() => ({
  refreshContest: vi.fn().mockResolvedValue(undefined),
  setPageHeaderActions: vi.fn(),
  submitExam: vi.fn().mockResolvedValue(true),
  flushAutoSaves: vi.fn().mockResolvedValue(undefined),
  flushPendingUploads: vi.fn().mockResolvedValue(undefined),
  saveStatus: "idle",
  cheatDetectionEnabled: false,
}));

vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({user: {id: "student"}}) }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: unknown) => typeof fallback === "string" ? fallback : _key,
  }),
}));

vi.mock("@/features/contest/hooks/useExamSessionFlow", () => ({
  useExamSessionFlow: () => ({
    contestId: "contest-1",
    contest: {
      id: "contest-1",
      name: "Exam",
      contestType: "paper_exam",
      examStatus: "in_progress",
      cheatDetectionEnabled: mocks.cheatDetectionEnabled,
      boundClassroomId: "classroom-1",
      endTime: "2026-07-26T12:00:00Z",
    },
    submitExam: mocks.submitExam,
    refreshContest: mocks.refreshContest,
    loading: false,
  }),
}));

vi.mock("@/features/contest/anticheat/examPrecheckGate", () => ({
  hasExamPrecheckPassed: () => true,
  syncExamPrecheckGateByStatus: vi.fn(),
}));

vi.mock("./hooks", () => ({
  getMarkedQuestionIds: () => new Set<string>(),
  saveMarkedQuestionIds: vi.fn(),
  usePaperExamAutoSave: () => ({
    failures: mocks.saveStatus === "error" ? new Map([["q1","offline"]]) : new Map(),
    saveIfDirty: vi.fn(),
    handleAnswerChange: vi.fn(),
    flushAll: mocks.flushAutoSaves,
  }),
  usePaperExamQuestions: () => ({
    items: [1, 2].map((number) => ({ kind: "question", data: {
      id: `q${number}`, order: number - 1, questionType: "true_false",
      contestId: "contest-1", prompt: `Is ${number} equal to ${number}?`, options: [], score: 1,
      explanation: "", createdAt: "2026-07-26T00:00:00Z", updatedAt: "2026-07-26T00:00:00Z",
    } })),
    sections: [],
    answers: {},
    setAnswers: vi.fn(),
    answeredIds: new Set<string>(),
    loadingQuestions: false,
  }),
}));

vi.mock("@/features/contest/contexts/ExamCaptureContext", () => ({
  useExamCapture: () => ({
    uploadSessionId: "",
    flushPendingUploads: mocks.flushPendingUploads,
    forceStopCapture: vi.fn(),
  }),
}));

vi.mock("@/features/app/contexts/PageHeaderActionsContext", () => ({
  usePageHeaderActions: () => mocks.setPageHeaderActions,
}));

vi.mock("@/features/contest/hooks", () => ({
  useContestRuntimeMode: () => ({ isRuntime: false }),
}));

describe("PaperExamAnsweringScreen contest refresh ownership", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
    vi.useFakeTimers();
    mocks.refreshContest.mockClear();
    mocks.setPageHeaderActions.mockClear();
    mocks.submitExam.mockClear();
    mocks.flushAutoSaves.mockReset().mockResolvedValue(undefined);
    mocks.flushPendingUploads.mockReset().mockResolvedValue(undefined);
    mocks.cheatDetectionEnabled = false;
    mocks.saveStatus = "idle";
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("delivers the screen entry after runtime admission arrives later than the answering screen", async () => {
    vi.useRealTimers();
    mocks.cheatDetectionEnabled = true;
    vi.mocked(localStorage.getItem).mockReturnValue("device-delayed");
    vi.spyOn(OpfsEvidenceStore, "open").mockRejectedValue(new Error("media unavailable"));
    const requests: Array<{ upload_scope?: { attempt_id: string }; observations?: { records: Array<{ event_type: string }> } }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
      requests.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ acked_through_seq: 100, processed_through_seq: 100,
        pending_commands: [], release_evidence_before_ms: 0, upload_status: "pending" }), { status: 200 });
    }));
    const runId = crypto.randomUUID();
    const attemptId = crypto.randomUUID();
    const run = { id: runId, participantId: 44, sessionState: "active", health: "healthy",
      registrySnapshot: { version: "v1", definitions: {} }, policySnapshot: {}, webcamRequired: false };
    let state: ExamRuntimeState | null = null;
    const CaptureRegistration = () => {
      const configure = useIntegrityUploadOwner()?.configure;
      useLayoutEffect(() => {
        configure?.({ enabled: true, contestId: "contest-1", integrityRun: run,
          snapshotProvider: () => ({ pageVisible: true, online: true, fullscreen: false,
            screenCapture: "disabled", webcamCapture: "disabled", activeSourceDescriptors: [] }) });
      }, [configure]);
      return null;
    };
    const tree = () => <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve"]}>
      <IntegrityUploadProvider contestId="contest-1" runtimeState={state}>
        <CaptureRegistration />
        <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Workspace />} /></Routes>
      </IntegrityUploadProvider>
    </MemoryRouter>;
    const { rerender, unmount } = render(tree());
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", {name:"Hand in"})).toBeTruthy();
    expect(requests).toEqual([]);
    state = { server_now: new Date().toISOString(), serverOffsetMs: 0,
      start_time: null, end_time: new Date(Date.now() + 60000).toISOString(), schedule_revision: 1,
      participant_id: 44, exam_status: "in_progress", integrity_run: { id: runId,
        session_state: "active", schedule_revision: 1, health: "healthy", accept_until: null },
      session_identity: { active_device_matches: true, device_id: "device-delayed", attempt_id: attemptId, next_sequence: 1 }, integrity_upload: null };
    rerender(tree());
    await waitFor(() => expect(requests.some((request) => request.upload_scope?.attempt_id === attemptId &&
      request.observations?.records.some((record) => record.event_type === "exam_entered"))).toBe(true), { timeout: 6000 });
    unmount();
  });

  it("returns to the selected hand-in question after navigating to another question", async () => {
    render(<MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve"]}>
      <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Workspace />} /></Routes>
    </MemoryRouter>);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", {name:"Hand in"}));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "1" }));
    });
    expect(screen.getByTestId("exam-question-card-q1")).toHaveTextContent("Is 1 equal to 1?");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "answering.navigation.nextQuestion" }));
    });
    expect(screen.getByTestId("exam-question-card-q2")).toHaveTextContent("Is 2 equal to 2?");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", {name:"Hand in"}));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "1" }));
    });
    expect(screen.getByTestId("exam-question-card-q1")).toHaveTextContent("Is 1 equal to 1?");
  });

  it("does not start a second contest poll while the workspace layout owns polling", () => {
    render(
      <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve"]}>
        <Routes>
          <Route
            path="/classrooms/:classroomId/contest/:contestId/solve"
            element={<Workspace />}
          />
        </Routes>
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(mocks.refreshContest).not.toHaveBeenCalled();
  });

  it.each([true, false])("waits a bounded time for monitoring uploads before submitting (uploads finish=%s)", async (finishes) => {
    let resolveMonitoring!: () => void;
    const monitoringRequest = new Promise<void>((resolve) => { resolveMonitoring = resolve; });
    mocks.flushPendingUploads.mockReturnValue(monitoringRequest);
    render(<MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve"]}>
      <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Workspace />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<p>Submitted</p>} /></Routes>
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", {name:"Hand in"}));
    fireEvent.click(screen.getByRole("button", {name:"確定交卷"}));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(mocks.flushAutoSaves).toHaveBeenCalledOnce();
    expect(mocks.flushPendingUploads).toHaveBeenCalledOnce();
    expect(mocks.submitExam).not.toHaveBeenCalled();
    await act(async () => {
      if (finishes) resolveMonitoring();
      else await vi.advanceTimersByTimeAsync(SUBMIT_UPLOAD_WAIT_MS);
      await vi.advanceTimersByTimeAsync(4000);
    });
    // Monitoring never holds a submission hostage: it goes through either way.
    expect(mocks.submitExam).toHaveBeenCalledOnce();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(mocks.flushAutoSaves.mock.invocationCallOrder[0]).toBeLessThan(mocks.submitExam.mock.invocationCallOrder[0]);
    expect(mocks.flushPendingUploads.mock.invocationCallOrder[0]).toBeLessThan(mocks.submitExam.mock.invocationCallOrder[0]);
  });

  it("drains debounced saves before ending the exam", async () => {
    let resolveSave!: () => void;
    mocks.flushAutoSaves.mockReturnValue(new Promise<void>((resolve) => { resolveSave = resolve; }));
    render(<MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/solve"]}>
      <Routes><Route path="/classrooms/:classroomId/contest/:contestId/solve" element={<Workspace />} />
        <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<p>Submitted</p>} /></Routes>
    </MemoryRouter>);
    fireEvent.click(screen.getByRole("button", {name:"Hand in"}));
    fireEvent.click(screen.getByRole("button", {name:"確定交卷"}));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(mocks.flushAutoSaves).toHaveBeenCalledOnce();
    expect(mocks.submitExam).not.toHaveBeenCalled();
    await act(async () => { resolveSave(); await vi.advanceTimersByTimeAsync(4000); });
    expect(mocks.submitExam).toHaveBeenCalledOnce();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(mocks.flushAutoSaves.mock.invocationCallOrder[0]).toBeLessThan(mocks.submitExam.mock.invocationCallOrder[0]);
  });

  it("header names the current question and its points", () => {
    setup(); expect(screen.getByRole("heading", {name:"第 1 題"})).toBeVisible();
    expect(screen.getByText(/1 分/)).toBeVisible();
  });
  it("toggles the mark from the header", () => {
    setup(); const mark=screen.getByRole("button", {name:"answering.mark.toggle"});
    fireEvent.click(mark); expect(mark).toHaveAttribute("aria-pressed","true");
  });
  it("shows save failure with a retry that flushes answers", async () => {
    mocks.saveStatus="error"; setup(); await act(async () => { fireEvent.click(screen.getByRole("button", {name:"重試"})); });
    expect(mocks.flushAutoSaves).toHaveBeenCalled();
  });
  it("registers a hand-in handler instead of its own modal", () => {
    setup(); expect(screen.getByRole("button", {name:"Hand in"})).toBeEnabled(); expect(screen.queryByRole("dialog", {name:"交卷"})).toBeNull();
  });
  it("flushes pending answers before submitting", async () => {
    mocks.flushAutoSaves.mockRejectedValue(new Error("offline")); setup();
    fireEvent.click(screen.getByRole("button", {name:"Hand in"}));
    fireEvent.click(screen.getByRole("button", {name:"確定交卷"}));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(mocks.flushAutoSaves).toHaveBeenCalled(); expect(mocks.submitExam).not.toHaveBeenCalled();
  });
  it("review=1 opens the hand-in dialog", () => {
    setup(true); expect(screen.getByRole("dialog", {name:"交卷"})).toBeVisible();
  });
});
