import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoundContest, ClassroomDetail } from "@/core/entities/classroom.entity";
import { TeacherExamsPanel } from "./TeacherExamsPanel";

const NOW = Date.parse("2026-12-03T06:00:00Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

const contest = (id: string, name: string, overrides: Partial<BoundContest> = {}): BoundContest => ({
  contestId: id,
  contestName: name,
  contestDescription: "",
  contestStatus: "published",
  contestType: "coding",
  contestStartTime: iso(NOW - HOUR),
  contestEndTime: iso(NOW + HOUR),
  contestOwnerUsername: "t",
  resultsPublished: false,
  participantCount: 32,
  submittedCount: 18,
  boundAt: iso(NOW - 100 * HOUR),
  ...overrides,
});

const running = contest("r1", "期中考 程式題");
const upcoming = contest("u1", "作業 6", {
  contestStartTime: iso(NOW + 48 * HOUR),
  contestEndTime: iso(NOW + 60 * HOUR),
});
const draft = contest("d1", "期末考", { contestStatus: "draft", contestStartTime: "" });
const endedPublished = contest("e1", "作業 5", {
  contestStartTime: iso(NOW - 50 * HOUR),
  contestEndTime: iso(NOW - 48 * HOUR),
  resultsPublished: true,
  submittedCount: 30,
});
const endedHidden = contest("e2", "小考 3", {
  contestStartTime: iso(NOW - 80 * HOUR),
  contestEndTime: iso(NOW - 79 * HOUR),
});

const classroomWith = (overrides: Partial<ClassroomDetail> = {}): ClassroomDetail =>
  ({
    id: "c1",
    name: "資料結構",
    description: "",
    contests: [endedHidden, draft, running, endedPublished, upcoming],
    announcements: [{ id: "a", title: "公告 a" }],
    members: [],
    ...overrides,
  }) as ClassroomDetail;

const renderPanel = (classroom: ClassroomDetail) => {
  const props = { onOpenContest: vi.fn(), onCreateContest: vi.fn() };
  render(<TeacherExamsPanel classroom={classroom} nowMs={NOW} {...props} />);
  return props;
};

const rowOf = (name: string) => screen.getByText(name).closest("[data-exam-row]") as HTMLElement;

describe("TeacherExamsPanel", () => {
  it("renders running, upcoming, drafts and ended in that order and hides empty sections", () => {
    renderPanel(classroomWith());
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "進行中",
      "即將開始",
      "草稿",
      "已結束",
    ]);
    cleanup();
    renderPanel(classroomWith({ contests: [running] }));
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["進行中"]);
  });

  it("running row shows 18 / 32 交卷 and a progress bar", () => {
    renderPanel(classroomWith());
    const row = rowOf("期中考 程式題");
    expect(row).toHaveTextContent("18 / 32 交卷");
    expect(row.querySelector("[style*='width: 56%']")).not.toBeNull();
  });

  it("omits the progress text when submittedCount is null", () => {
    renderPanel(classroomWith({ contests: [{ ...running, submittedCount: null }] }));
    expect(rowOf("期中考 程式題")).not.toHaveTextContent("交卷");
  });

  it("ended row shows the submitted text and 成績已公布 or 成績未公布", () => {
    renderPanel(classroomWith());
    const published = rowOf("作業 5");
    expect(published).toHaveTextContent("30 / 32 交卷");
    expect(within(published).getByText("成績已公布")).toBeInTheDocument();
    expect(within(rowOf("小考 3")).getByText("成績未公布")).toBeInTheDocument();
  });

  it("upcoming rows are tagged 已發布, drafts 草稿", () => {
    renderPanel(classroomWith());
    expect(within(rowOf("作業 6")).getByText("已發布")).toBeInTheDocument();
    expect(within(rowOf("期末考")).getByText("草稿")).toBeInTheDocument();
    expect(rowOf("期末考")).toHaveTextContent("—");
  });

  it("建立考試 calls onCreateContest", () => {
    const props = renderPanel(classroomWith());
    fireEvent.click(screen.getByRole("button", { name: "建立考試" }));
    expect(props.onCreateContest).toHaveBeenCalled();
  });

  it("empty classroom shows 尚無考試 with 建立考試", () => {
    renderPanel(classroomWith({ contests: [] }));
    expect(screen.getByText("尚無考試")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "建立考試" })).toBeInTheDocument();
  });

  it("clicking a row calls onOpenContest with its id", () => {
    const props = renderPanel(classroomWith());
    fireEvent.click(screen.getByRole("button", { name: "作業 6" }));
    expect(props.onOpenContest).toHaveBeenCalledWith("u1");
  });

  it("has no announcements rail", () => {
    renderPanel(classroomWith());
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByText("公告 a")).not.toBeInTheDocument();
  });

  it("shows the classroom description as one line when present", () => {
    renderPanel(classroomWith({ description: "週三 13:20" }));
    expect(screen.getByText("週三 13:20")).toBeInTheDocument();
  });
});
