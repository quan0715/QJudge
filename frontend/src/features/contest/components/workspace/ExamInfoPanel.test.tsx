import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamInfoPanel } from "./ExamInfoPanel";

vi.mock("./overview/useExamDetails", () => ({
  useExamDetails: () => ({ courseName: "計算機概論", announcements: [] }),
}));

it("preserves the exam rules list and code blocks in the info panel", async () => {
  const contest = { rules: "- First rule\n- Second rule\n\n```cpp\nint main() {}\n```" } as ContestDetail;
  render(<ExamInfoPanel contest={contest} />);
  expect(await screen.findByRole("list")).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("code")).toHaveTextContent("int main() {}");
});

it("shows the home details and the personal deadline in the workspace", async () => {
  const contest = {
    name: "期末考", description: "請使用 C++", contestType: "coding", cheatDetectionEnabled: true,
    allowMultipleJoins: false, attendanceCheckEnabled: true, attendanceStatus: { checkInStatus: "photo_confirmed" },
    startTime: "2026-12-01T08:00:00Z", endTime: "2026-12-31T08:00:00Z",
    individualDurationMinutes: 90, startedAt: "2026-12-12T08:00:00Z",
  } as ContestDetail;
  render(<ExamInfoPanel contest={contest} />);
  expect(await screen.findByText("請使用 C++")).toBeVisible();
  for (const text of ["計算機概論", "期末考", "程式題", "1 小時 30 分鐘", "線上監考", "全螢幕作答", "重新進入", "已簽到"]) {
    expect(screen.getByText(text)).toBeVisible();
  }
  expect(screen.getByText("自動交卷時間").nextElementSibling?.querySelector("time")).toHaveAttribute("datetime", "2026-12-12T09:30:00.000Z");
});

it("includes the language-neutral coding guide without teacher rules", () => {
  render(<ExamInfoPanel contest={{ contestType: "coding" } as ContestDetail} />);
  expect(screen.getByText("codingGuide.title")).toBeVisible();
  expect(screen.getByText("codingGuide.inputText")).toBeVisible();
  expect(screen.getByText("codingGuide.conduct")).toBeVisible();
  expect(screen.getByText("TLE")).toBeVisible();
  expect(screen.queryByText(/C\+\+|cin\b|cout\b/)).toBeNull();
});

it("keeps the coding guide out of paper exams", () => {
  render(<ExamInfoPanel contest={{ contestType: "paper_exam" } as ContestDetail} />);
  expect(screen.queryByText("codingGuide.title")).toBeNull();
});
