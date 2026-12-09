import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { TeacherExamList } from "./TeacherExamList";

const start = "2026-12-01T10:00:00Z";
const end = "2026-12-01T12:00:00Z";
const now = Date.parse(start);

function exam(name: string, values: Partial<BoundContest> = {}): BoundContest {
  return {
    contestId: name, contestName: name, contestDescription: "", contestOwnerUsername: "teacher",
    contestStatus: "published", contestType: "coding", contestStartTime: start,
    contestEndTime: end, boundAt: start, participantCount: 20, submittedCount: 12, ...values,
  };
}

it("groups exams in lifecycle order, skips empty groups, and opens the selected exam", () => {
  const onOpen = vi.fn();
  const contests = [
    exam("期末考", { contestEndTime: start }),
    exam("草稿題", { contestStatus: "draft" }),
    exam("現場測驗"),
  ];
  render(<TeacherExamList contests={contests} nowMs={now} onOpen={onOpen} />);
  expect(screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent)).toEqual(["進行中", "草稿", "已結束"]);
  const running = screen.getByRole("button", { name: "現場測驗" });
  expect(running).toHaveAttribute("data-exam-focus", "");
  expect(running).toHaveAttribute("data-tone", "running");
  expect(running).toHaveTextContent("12");
  expect(running).toHaveTextContent("/ 20 交卷");
  expect(running.querySelector("[style*='60%']")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "草稿題" })).toHaveAttribute("data-exam-row", "");
  expect(screen.getByRole("button", { name: "期末考" })).toHaveAttribute("data-exam-row", "");
  fireEvent.click(running);
  expect(onOpen).toHaveBeenCalledWith("現場測驗");
});

it("shows the submission count and result publication status for each ended exam", () => {
  const contests = [
    exam("期中考", { contestEndTime: start, submittedCount: 30, participantCount: 32, resultsPublished: true }),
    exam("隨堂測驗", { contestEndTime: start, submittedCount: 0, resultsPublished: false }),
  ];
  render(<TeacherExamList contests={contests} nowMs={now} onOpen={vi.fn()} />);

  const published = screen.getByRole("button", { name: "期中考" });
  expect(published).toHaveTextContent("30 / 32 交卷");
  expect(within(published).getByText("成績已公布")).toHaveAttribute("data-tone", "success");

  const unpublished = screen.getByRole("button", { name: "隨堂測驗" });
  expect(unpublished).toHaveTextContent("0 / 20 交卷");
  expect(within(unpublished).getByText("成績未公布")).toHaveAttribute("data-tone", "neutral");
});

it("shows the start time for an upcoming exam and omits an unavailable submission count", () => {
  render(<TeacherExamList contests={[exam("即將測驗", { contestStartTime: end }), exam("測驗乙", { submittedCount: null })]} nowMs={now} onOpen={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "即將開始" })).toBeInTheDocument();
  expect(within(screen.getByRole("button", { name: "即將測驗" })).getByText(/\d+:\d+/s, { selector: '[data-tone="neutral"]' })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "測驗乙" })).not.toHaveTextContent("交卷");
});
