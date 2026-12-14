import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { ClassroomExamList } from "./ClassroomExamList";

const NOW = Date.parse("2026-12-03T06:00:00Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

const exam = (name: string, values: Partial<BoundContest> = {}): BoundContest => ({
  contestId: name, contestName: name, contestDescription: "", contestOwnerUsername: "t",
  contestStatus: "published", contestType: "coding", contestStartTime: iso(NOW - HOUR),
  contestEndTime: iso(NOW + HOUR), boundAt: iso(NOW - 100 * HOUR), participantCount: 20,
  submittedCount: null, resultsPublished: false, ...values,
});

const running = exam("期中考");
const upcoming = exam("小考", { contestStartTime: iso(NOW + 48 * HOUR), contestEndTime: iso(NOW + 50 * HOUR) });
const ended = exam("作業", { contestStartTime: iso(NOW - 50 * HOUR), contestEndTime: iso(NOW - 48 * HOUR) });
const sections = [["running", "進行中"], ["upcoming", "即將開始"], ["ended", "已結束"]] as const;
const rowOf = (name: string) => screen.getByText(name).closest("[data-exam-row]") as HTMLElement;

it("lists every group as the same rows, in the given order, and skips empty groups", () => {
  render(<ClassroomExamList contests={[ended, running]} nowMs={NOW} sections={sections} emptyLabel="尚無考試"
    describe={() => ({})} onOpen={vi.fn()} />);
  expect(screen.getAllByRole("heading").map((node) => node.textContent)).toEqual(["進行中", "已結束"]);
  expect(rowOf("期中考").querySelector('[data-exam-type="coding"]')).toHaveAttribute("width", "20");
  expect(rowOf("期中考")).toHaveAttribute("data-highlight", "true");
  expect(rowOf("作業")).not.toHaveAttribute("data-highlight");
});

it("fills each row with its caller's meta and trailing and opens it on click", () => {
  const onOpen = vi.fn();
  render(<ClassroomExamList contests={[upcoming]} nowMs={NOW} sections={sections} emptyLabel="尚無考試"
    describe={(contest, group) => ({ meta: `${group} 說明`, trailing: <span>{contest.contestName} 狀態</span> })}
    onOpen={onOpen} />);
  const row = rowOf("小考");
  expect(row).toHaveTextContent("upcoming 說明");
  expect(row).toHaveTextContent("小考 狀態");
  fireEvent.click(row);
  expect(onOpen).toHaveBeenCalledWith(upcoming);
});

it("keeps an interactive trailing action from opening the row", () => {
  const onOpen = vi.fn();
  const onEnter = vi.fn();
  render(<ClassroomExamList contests={[running]} nowMs={NOW} sections={sections} emptyLabel="尚無考試"
    describe={() => ({ trailing: <button type="button" onClick={onEnter}>進入</button>, trailingInteractive: true })}
    onOpen={onOpen} />);
  fireEvent.click(screen.getByRole("button", { name: "進入" }));
  expect(onEnter).toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "期中考" }));
  expect(onOpen).toHaveBeenCalledWith(running);
});

it("says so when there are no exams", () => {
  render(<ClassroomExamList contests={[]} nowMs={NOW} sections={sections} emptyLabel="尚無考試"
    describe={() => ({})} onOpen={vi.fn()} />);
  expect(screen.getByText("尚無考試")).toBeInTheDocument();
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
});
