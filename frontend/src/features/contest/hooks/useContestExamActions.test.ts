import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { examSessionRepository } from "@/infrastructure/api/repositories/exam.repository";
import { useContestExamActions } from "./useContestExamActions";

afterEach(() => vi.restoreAllMocks());

function setup(extra: Partial<ContestDetail> = {}) {
  const onError = vi.fn();
  const navigate = vi.fn();
  const { result } = renderHook(() => useContestExamActions({
    contest: { id: "exam", contestType: "paper_exam", cheatDetectionEnabled: false, ...extra } as ContestDetail,
    contestId: "exam", classroomId: "room", hasEnded: false,
    refreshContest: async () => {}, navigate, onError,
    messages: { startError: "start", popupBlocked: "blocked", endError: "end", exitError: "exit" },
  }));
  return { launch: result.current.handleStartExam, navigate, onError };
}

it("does not start an attempt if the exam tab is blocked", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  const start = vi.spyOn(examSessionRepository, "startExam");
  const { launch, onError, navigate } = setup();
  await launch();
  expect(onError).toHaveBeenCalledWith("blocked");
  expect(start).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
});

it("opens the tab during the click, shows the welcome screen before starting the exam", async () => {
  const replace = vi.fn();
  const tab = { location: { replace }, opener: window, closed: false };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const start = vi.spyOn(examSessionRepository, "startExam").mockResolvedValue({ status: "started" });
  const { launch, navigate } = setup();
  const pending = launch();
  expect(open).toHaveBeenCalledOnce();
  expect(tab.opener).toBeNull();

  await pending;
  expect(start).not.toHaveBeenCalled();
  expect(replace).toHaveBeenCalledWith("/classrooms/room/contest/exam/exam-welcome");
  expect(navigate).not.toHaveBeenCalled();
});

it("keeps patrol entry and resumption in one tab", async () => {
  const popup = vi.spyOn(window, "open");
  const start = vi.spyOn(examSessionRepository, "startExam").mockResolvedValue({ status: "resumed" });
  const exam = { contestType: "coding" as const, attendancePatrol: true };
  const first = setup(exam);
  await first.launch();
  expect(first.navigate).toHaveBeenCalledWith("/classrooms/room/contest/exam/exam-welcome");
  expect(start).not.toHaveBeenCalled();
  const resume = setup({ ...exam, examStatus: "paused" });
  await resume.launch();
  expect(start).toHaveBeenCalledOnce();
  expect(resume.navigate).toHaveBeenCalledWith(expect.stringContaining("/solve"), { replace: true });
  expect(popup).not.toHaveBeenCalled();
});
