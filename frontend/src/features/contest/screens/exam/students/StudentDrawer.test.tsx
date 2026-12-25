import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail, ParticipantDashboard } from "@/core/entities/contest.entity";
import StudentDrawer from "./StudentDrawer";
import { StudentSpotlight } from "./StudentSpotlight";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const person = (userId: string, name: string, extra = {}) => ({
  userId, username: "s" + userId, displayName: name, score: 0, joinedAt: "", examStatus: "submitted", violationCount: 0, ...extra,
});
vi.mock("../../../contexts", () => ({
  useContestAdmin: () => ({ participants: [person("1", "王小明"), person("3", "", { examStatus: "not_started" })] }),
}));
const status = (code: string) => ({ code, label: code, color: "gray" });
const live = { connectionStatus: "live", liveMonitoringOnline: true, liveMonitoringSources: ["screen_share"], lastCheckpointAt: "2026-11-01T01:40:00Z", examStatus: "in_progress" };
const dashboard = (userId: string, extra = {}) => ({
  contestType: "paper_exam",
  participant: { ...person(userId, "王小明"), startedAt: "2026-11-01T01:00:00Z", leftAt: "2026-11-01T02:00:00Z", ...extra },
  overview: { totalScore: 5, maxScore: 10, rank: 1, totalParticipants: 3 },
  report: {
    questionDetails: [
      { questionId: "a", questionLabel: "1", index: 1, questionType: "essay", prompt: "Explain A", options: [], answer: {}, score: 4, maxScore: 4, status: status("correct"), feedback: "", gradedByUsername: null, gradedAt: null, isCorrect: true, correctAnswer: null, explanation: "" },
      { questionId: "b", questionLabel: "2", index: 2, questionType: "essay", prompt: "Explain B", options: [], answer: {}, score: 1, maxScore: 6, status: status("partial"), feedback: "Missing the second case", gradedByUsername: "teacher", gradedAt: null, isCorrect: false, correctAnswer: null, explanation: "" },
      { questionId: "c", questionLabel: "3", index: 3, questionType: "essay", prompt: "Explain C", options: [], answer: {}, score: null, maxScore: 2, status: status("missing"), feedback: "", gradedByUsername: null, gradedAt: null, isCorrect: null, correctAnswer: null, explanation: "" },
    ],
  },
  timeline: [],
  eventFeed: [
    { incidentKey: "k4", eventType: "submit_code", priority: 2, category: "other", penalized: false, firstAt: "2026-11-01T00:55:00Z", lastAt: "2026-11-01T00:55:00Z", count: 1, hasEvidence: false, summary: "Submitted code for problem: 98765", source: "activity" },
    { incidentKey: "k1", eventType: "tab_hidden", priority: 2, category: "focus", penalized: true, firstAt: "2026-11-01T01:20:00Z", lastAt: "2026-11-01T01:21:00Z", count: 2, hasEvidence: false, summary: "切換分頁", source: "exam_event" },
    { incidentKey: "k3", eventType: "heartbeat_gap", priority: 0, category: "other", penalized: false, firstAt: "2026-11-01T01:30:00Z", lastAt: "2026-11-01T01:30:00Z", count: 1, hasEvidence: false, summary: "", source: "exam_event" },
    { incidentKey: "k2", eventType: "start_exam", priority: 0, category: "lifecycle", penalized: false, firstAt: "2026-11-01T01:00:00Z", lastAt: "2026-11-01T01:00:00Z", count: 1, hasEvidence: false, summary: "開始作答", source: "exam_event" },
  ],
  actions: { canOpenGrading: true },
}) as unknown as ParticipantDashboard;
const state = vi.hoisted(() => ({
  download: vi.fn(),
  participant: {} as Record<string, unknown>,
  actions: { canOpenGrading: true } as Record<string, unknown>,
  refresh: [] as Array<number | undefined>,
  reload: vi.fn(),
  unlock: vi.fn(async () => true),
  reopen: vi.fn(async () => true),
  retake: vi.fn(async () => true),
  lock: vi.fn(async () => true),
  updateStatus: vi.fn(async () => true),
}));
vi.mock("../../../hooks/useParticipantDashboard", () => ({
  useParticipantDashboard: (_contest: string, userId: string, options: { refreshIntervalMs?: number } = {}) => {
    state.refresh.push(options.refreshIntervalMs);
    if (userId === "3") return { data: null, loading: false, error: "Not found", refresh: vi.fn() };
    const base = dashboard(userId, state.participant);
    return {
      data: { ...base, actions: { ...base.actions, ...state.actions } },
      loading: false,
      error: "",
      refresh: state.reload,
    };
  },
}));
vi.mock("../../../hooks/useParticipantActions", () => ({
  useParticipantActions: () => ({
    busy: false,
    unlock: state.unlock,
    reopen: state.reopen,
    retake: state.retake,
    lock: state.lock,
    updateStatus: state.updateStatus,
    resetExamRecord: vi.fn(async () => true),
    downloadReport: state.download,
    startAssistedAttendance: vi.fn(),
    confirmModalProps: {
      open: false,
      title: "",
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    },
  }),
}));

const ended = { id: "e", name: "期中考", contestType: "paper_exam", startTime: "2020-01-01T00:00:00Z", endTime: "2020-01-01T02:00:00Z" } as ContestDetail;
const running = { ...ended, endTime: "2090-01-01T00:00:00Z" } as ContestDetail;
const onSelect = vi.fn();
const onClose = vi.fn();
function open(studentId = "1", contest = ended) {
  render(
    <MemoryRouter>
      <StudentDrawer now={Date.now()} classroomId="c" contest={contest} studentId={studentId} order={["1", "2", "3"]} onSelect={onSelect} onClose={onClose} />
    </MemoryRouter>,
  );
}
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); state.participant = {}; state.actions = { canOpenGrading: true }; state.refresh = []; });
afterEach(() => vi.clearAllMocks());

it("updates live actions and polling at both boundaries and across students", () => {
  state.participant = live;
  state.actions = { canEditStatus: true };
  const drawer = (now: number, studentId: string) => (
    <MemoryRouter>
      <StudentDrawer key={studentId} now={now} classroomId="c" contest={ended} studentId={studentId}
        order={["1", "2"]} onSelect={onSelect} onClose={onClose} />
    </MemoryRouter>
  );
  const start = Date.parse(ended.startTime);
  const lock = () => screen.queryByRole("button", { name: /examWorkspace\.students\.proctorActions\.lock/ });
  const { rerender } = render(drawer(start - 1, "1"));
  expect(lock()).toBeNull();
  rerender(drawer(start, "1"));
  expect(state.refresh.at(-1)).toBe(10000);
  expect(lock()).toBeVisible();
  rerender(drawer(start + 1, "2"));
  expect(lock()).toBeVisible();
  rerender(drawer(Date.parse(ended.endTime), "2"));
  expect(state.refresh.at(-1)).toBeUndefined();
  expect(lock()).toBeNull();
  expect(state.reload).toHaveBeenCalledTimes(2);
});

it("leads a finished exam with the score as a plain figure beside the answers", () => {
  open();
  const drawer = screen.getByRole("dialog", { name: "王小明" });
  expect(within(drawer).getByRole("heading", { name: "王小明" })).toBeVisible();
  expect(within(drawer).getByText("5")).toBeVisible();
  expect(within(drawer).getByText("/ 10")).toBeVisible();
  expect(within(drawer).getByText("Explain A")).toBeVisible();
  expect(within(drawer).queryByRole("region", { name: "examWorkspace.students.monitoring.title" })).toBeNull();
});

it("leads a running exam with the student's live status instead of a score", () => {
  state.participant = live;
  open("1", running);
  const monitoring = screen.getByRole("region", { name: "examWorkspace.students.monitoring.title" });
  expect(within(monitoring).getByText("examWorkspace.students.monitoring.live")).toBeVisible();
  expect(within(monitoring).getByText("examWorkspace.students.monitoring.sharing")).toBeVisible();
  expect(within(monitoring).getByText("2 / 3")).toBeVisible();
  expect(screen.queryByText("examWorkspace.students.totalScore")).toBeNull();
  expect(state.refresh.at(-1)).toBeGreaterThan(0);
});

it("does not keep refreshing once the exam is over", () => {
  open();
  expect(state.refresh.at(-1)).toBeUndefined();
});

it("jumps to a question from the answer grid", () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  open();
  fireEvent.click(within(screen.getByRole("group", { name: "examWorkspace.students.questions" })).getByRole("button", { name: "2" }));
  expect(scroll.mock.contexts[0]).toHaveProperty("id", "student-question-b");
});

it("keeps only the questions that lost points", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.students.answerFilters.lost" }));
  expect(screen.queryByText("Explain A")).toBeNull();
  expect(screen.getByText("Explain B")).toBeVisible();
});

it("uses a contest title instead of a bank ID in the timeline and detail", () => {
  open("1", { ...ended, problems: [{ id: "7", problemId: "98765", label: "B", title: "Count" }] });
  fireEvent.click(screen.getByText("B. Count"));
  expect(screen.getAllByText("B. Count")).toHaveLength(2);
  expect(screen.queryByText(/98765/)).toBeNull();
});

it("lists answer events newest first with penalties marked", () => {
  open();
  const events = within(screen.getByRole("list", { name: "examWorkspace.students.timeline" })).getAllByRole("button");
  expect(events.map((event) => event.textContent)).toEqual([
    expect.stringContaining("heartbeat_gap"), expect.stringContaining("切換分頁"), expect.stringContaining("開始作答"), expect.stringContaining("submit_code"),
  ]);
  expect(events[1]).toHaveAttribute("data-penalized", "true");
});

it("keeps the drawer open while an event's detail is shown over it", () => {
  open();
  const events = within(screen.getByRole("list", { name: "examWorkspace.students.timeline" })).getAllByRole("button");
  fireEvent.click(events[1]);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});

it("walks the list it was opened from with J, K and the arrows", () => {
  open("2");
  fireEvent.keyDown(document.body, { key: "j" });
  expect(onSelect).toHaveBeenLastCalledWith("3");
  fireEvent.keyDown(document.body, { key: "k" });
  expect(onSelect).toHaveBeenLastCalledWith("1");
  fireEvent.click(screen.getByRole("button", { name: "participants.actions.download" }));
  expect(state.download).toHaveBeenCalledWith("王小明");
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.students.next" }));
  expect(onSelect).toHaveBeenLastCalledWith("3");
});

it("closes with the close button and with Escape", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.students.close" }));
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("stays open when Escape closes the student search over it", () => {
  open();
  const closeSearch = vi.fn();
  render(<StudentSpotlight onSelect={vi.fn()} onClose={closeSearch} />);
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  expect(closeSearch).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});

it("sends a question to the grading desk for this student", () => {
  open();
  const links = screen.getAllByRole("link", { name: "examWorkspace.students.openGrading" });
  expect(links[1].getAttribute("href")).toContain("/classrooms/c/contest/e/admin/results?mode=work&");
  expect(links[1].getAttribute("href")).toContain("grading_question=b");
  expect(links[1].getAttribute("href")).toContain("grading_student=1");
});

it("shows who a student is when they never entered the exam", () => {
  open("3");
  expect(screen.getByRole("heading", { name: "s3" })).toBeVisible();
  expect(screen.getByText("examStatus.not_started")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows the student's avatar beside their name and ID", () => {
  open();
  const identity = screen.getByRole("heading", { name: "王小明" }).closest("div")!.parentElement!;
  expect(within(identity).getByRole("img", { name: "王小明" })).toBeVisible();
  expect(within(identity).getByText("s1")).toBeVisible();
});

it("labels each answer's result so it reads at a glance", () => {
  open();
  const results = screen.getAllByRole("article").map((article) => article.getAttribute("data-tone"));
  expect(results).toEqual(["full", "partial", "blank"]);
  const second = screen.getAllByRole("article")[1];
  expect(within(second).getByRole("img", { name: "examWorkspace.students.tones.partial" })).toBeVisible();
});

it("sets the teacher's feedback apart with who wrote it", () => {
  open();
  const feedback = screen.getByRole("note", { name: "examWorkspace.students.feedback" });
  expect(within(feedback).getByText("Missing the second case")).toBeVisible();
  expect(within(feedback).getByText(/teacher/)).toBeVisible();
  expect(screen.queryByRole("region", { name: "examWorkspace.students.proctorActions.title" })).toBeNull();
});

it("offers lock and force submit during a running exam", async () => {
  state.participant = live;
  state.actions = { canEditStatus: true };
  open("1", running);

  const actionsRegion = screen.getByRole("region", { name: "examWorkspace.students.proctorActions.title" });
  fireEvent.click(within(actionsRegion).getByRole("button", { name: /examWorkspace\.students\.proctorActions\.lock/ }));
  fireEvent.keyDown(document.body, { key: "j" });
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("proctoringPanel.manualLockReasonLabel"), {
    target: { value: "多次切出視窗" },
  });
  const lockBtns = screen.getAllByRole("button", { name: /examWorkspace\.students\.proctorActions\.lock/ });
  fireEvent.click(lockBtns[lockBtns.length - 1]);
  expect(state.lock).toHaveBeenCalledWith("多次切出視窗");
  // The lock dialog is modal: the drawer behind it is hidden until it closes.
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "proctoringPanel.manualLockModalTitle" })).toBeNull());

  fireEvent.click(within(actionsRegion).getByRole("button", { name: /examWorkspace\.students\.proctorActions\.forceSubmit/ }));
  const submitBtns = screen.getAllByRole("button", { name: /examWorkspace\.students\.proctorActions\.forceSubmit/ });
  fireEvent.click(submitBtns[submitBtns.length - 1]);
  expect(state.updateStatus).toHaveBeenCalledWith("submitted", "");
});

it("confirms a fresh timed attempt separately when the old deadline has passed", async () => {
  state.participant = { examStatus: "submitted" };
  state.actions = { canReopenExam: false, retakeAttemptId: "prior" };
  open("1", { ...running, contestType: "coding", individualDurationMinutes: 180 });
  const label = "examWorkspace.students.proctorActions.retake";
  expect(screen.queryByRole("button", { name: "examWorkspace.students.proctorActions.reopen" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: label }));
  expect(state.retake).not.toHaveBeenCalled();
  const modal = await screen.findByText("examWorkspace.students.proctorActions.confirmRetake");
  const dialog = modal.closest('[role="alertdialog"], [role="dialog"], dialog')!;
  fireEvent.click(within(dialog as HTMLElement).getByRole("button", { name: label }));
  expect(state.retake).toHaveBeenCalledWith("prior");
});

it("supports unlock for locked examinees and reopen when permitted", () => {
  state.participant = { examStatus: "locked" };
  state.actions = { canUnlock: true, canReopenExam: true };
  open("1", running);

  const actionsRegion = screen.getByRole("region", { name: "examWorkspace.students.proctorActions.title" });
  fireEvent.click(within(actionsRegion).getByRole("button", { name: "examWorkspace.students.proctorActions.unlock" }));
  expect(state.unlock).toHaveBeenCalledTimes(1);

  fireEvent.click(within(actionsRegion).getByRole("button", { name: "examWorkspace.students.proctorActions.reopen" }));
  expect(state.reopen).toHaveBeenCalledTimes(1);
});
