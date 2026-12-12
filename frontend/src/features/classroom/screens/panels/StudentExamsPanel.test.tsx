import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  BoundContest,
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import { StudentExamsPanel } from "./StudentExamsPanel";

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
  participantCount: 30,
  submittedCount: null,
  boundAt: iso(NOW - 100 * HOUR),
  ...overrides,
});

const running = contest("r1", "期中考 程式題");
const ended = contest("e1", "作業 5", {
  contestStartTime: iso(NOW - 50 * HOUR),
  contestEndTime: iso(NOW - 48 * HOUR),
  resultsPublished: true,
});
const upcomingPaper = contest("u1", "小考 4", {
  contestType: "paper_exam",
  contestStartTime: iso(NOW + 48 * HOUR),
  contestEndTime: iso(NOW + 50 * HOUR),
});

const announcement = (id: string, isPinned = false): ClassroomAnnouncement => ({
  id,
  title: `公告 ${id}`,
  content: "",
  isPinned,
  createdByUsername: "t",
  createdAt: iso(NOW - HOUR),
  updatedAt: iso(NOW - HOUR),
});

const classroomWith = (overrides: Partial<ClassroomDetail> = {}): ClassroomDetail =>
  ({
    id: "c1",
    name: "資料結構",
    description: "",
    contests: [running, ended],
    announcements: [],
    members: [],
    ...overrides,
  }) as ClassroomDetail;

const renderPanel = (
  classroom: ClassroomDetail,
  myResults: ClassroomMyResult[] | null = [],
  handlers: Partial<Record<string, ReturnType<typeof vi.fn>>> = {},
) => {
  const props = {
    onEnterExam: vi.fn(),
    onPreviewExam: vi.fn(),
    onViewAllAnnouncements: vi.fn(),
    onViewAnnouncement: vi.fn(),
    ...handlers,
  };
  render(<StudentExamsPanel classroom={classroom} myResults={myResults} nowMs={NOW} {...props} />);
  return props;
};

const rowOf = (name: string) => screen.getByText(name).closest("[data-exam-row]") as HTMLElement;

describe("StudentExamsPanel", () => {
  it("shows running, upcoming and ended sections and hides empty ones", () => {
    renderPanel(classroomWith());
    expect(screen.getByRole("heading", { name: "進行中" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "已結束" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "即將開始" })).not.toBeInTheDocument();
  });

  it("shows 尚無考試 when there are no exams", () => {
    renderPanel(classroomWith({ contests: [] }));
    expect(screen.getByText("尚無考試")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "進行中" })).not.toBeInTheDocument();
  });

  it("running row has 進入考試 that calls onEnterExam", () => {
    const props = renderPanel(classroomWith());
    const card = rowOf("期中考 程式題");
    expect(card).toHaveAttribute("data-highlight", "true");
    expect(card).toHaveTextContent("截止");
    const enter = within(card).getByRole("button", { name: "進入考試" });
    expect(enter).toHaveAttribute("data-kind", "text");
    expect(enter.querySelector("svg")).not.toBeNull();
    fireEvent.click(enter);
    expect(props.onEnterExam).toHaveBeenCalledWith("r1");
    expect(props.onPreviewExam).not.toHaveBeenCalled();
  });

  it("opens the preview when clicking a running exam's title", () => {
    const props = renderPanel(classroomWith());
    fireEvent.click(screen.getByRole("button", { name: "期中考 程式題" }));
    expect(props.onPreviewExam).toHaveBeenCalledWith(running);
  });

  it("running row shows 已交卷 instead when myResults says submitted", () => {
    renderPanel(classroomWith(), [{ contestId: "r1", submitted: true, score: null, maxScore: null }]);
    const row = rowOf("期中考 程式題");
    expect(within(row).getByText("已交卷")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "進入考試" })).not.toBeInTheDocument();
  });

  it("upcoming paper exam shows 未開始 and marks 紙本", () => {
    renderPanel(classroomWith({ contests: [upcomingPaper] }));
    const row = rowOf("小考 4");
    expect(within(row).getByText("未開始")).toBeInTheDocument();
    expect(row).toHaveTextContent("紙本");
    expect(row).toHaveTextContent("開始");
    expect(row).not.toHaveAttribute("data-highlight");
  });

  it("lays running and upcoming exams out as the same list rows as ended ones", () => {
    renderPanel(classroomWith({ contests: [running, upcomingPaper, ended] }));
    for (const name of ["期中考 程式題", "小考 4", "作業 5"]) {
      expect(rowOf(name)).not.toHaveAttribute("data-exam-focus");
    }
  });

  it("ended row shows red-pen score / max when results are published", () => {
    renderPanel(classroomWith(), [{ contestId: "e1", submitted: true, score: 86, maxScore: 100 }]);
    const row = rowOf("作業 5");
    expect(row).toHaveTextContent("86 / 100");
    expect(within(row).getByText("86").closest("[data-ink]")).toHaveAttribute("data-ink", "true");
  });

  it("shows my submitted score in an open individual exam without class publication", () => {
    renderPanel(classroomWith({ contests: [{ ...running, individualDurationMinutes: 90 }] }),
      [{ contestId: "r1", submitted: true, score: 86, maxScore: 100 }]);
    expect(rowOf(running.contestName)).toHaveTextContent("86 / 100");
  });

  it("names an individual exam's time limit and its entry cutoff", () => {
    renderPanel(classroomWith({ contests: [{ ...running, individualDurationMinutes: 90 }] }));
    expect(rowOf(running.contestName)).toHaveTextContent(/限時 90 分鐘 · .+ 截止/);
  });

  it("shows 評測中 while an individual exam's submissions are still judged", () => {
    renderPanel(classroomWith({ contests: [{ ...running, individualDurationMinutes: 90 }] }),
      [{ contestId: "r1", submitted: true, score: null, maxScore: 100, judging: true }]);
    expect(within(rowOf(running.contestName)).getByText("評測中")).toBeInTheDocument();
  });

  it("shows 0 / 100 for a zero score", () => {
    renderPanel(classroomWith(), [{ contestId: "e1", submitted: true, score: 0, maxScore: 100 }]);
    expect(rowOf("作業 5")).toHaveTextContent("0 / 100");
  });

  it("shows 未參加 when published but score is null", () => {
    renderPanel(classroomWith(), [{ contestId: "e1", submitted: false, score: null, maxScore: 100 }]);
    expect(within(rowOf("作業 5")).getByText("未參加")).toBeInTheDocument();
  });

  it("shows 成績未公布 when results are not published", () => {
    renderPanel(classroomWith({ contests: [{ ...ended, resultsPublished: false }] }), []);
    expect(within(rowOf("作業 5")).getByText("成績未公布")).toBeInTheDocument();
  });

  it("ended rows show only the publish state when myResults is null", () => {
    renderPanel(classroomWith(), null);
    const row = rowOf("作業 5");
    expect(within(row).getByText("成績已公布")).toBeInTheDocument();
    expect(within(row).queryByText("未參加")).not.toBeInTheDocument();
  });

  it("clicking a row calls onPreviewExam", () => {
    const props = renderPanel(classroomWith());
    fireEvent.click(screen.getByRole("button", { name: "作業 5" }));
    expect(props.onPreviewExam).toHaveBeenCalledWith(ended);
  });

  it("announcements rail lists at most 4, pinned first, with 查看全部 when there are more", () => {
    const props = renderPanel(
      classroomWith({
        announcements: ["a", "b", "c", "d"].map((id) => announcement(id)).concat(announcement("p", true)),
      }),
    );
    const rail = screen.getByRole("complementary");
    const items = within(rail).getAllByRole("button").filter((el) => el.textContent?.startsWith("公告"));
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("公告 p");
    fireEvent.click(within(rail).getByRole("button", { name: "查看全部" }));
    expect(props.onViewAllAnnouncements).toHaveBeenCalled();
  });

  it("hides 查看全部 with four or fewer announcements and opens one on click", () => {
    const props = renderPanel(classroomWith({ announcements: [announcement("a")] }));
    expect(screen.queryByRole("button", { name: "查看全部" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /公告 a/ }));
    expect(props.onViewAnnouncement).toHaveBeenCalledWith(announcement("a"));
  });

  it("shows the classroom description as one line when present and nothing when empty", () => {
    renderPanel(classroomWith({ description: "週三 13:20 工程三館" }));
    expect(screen.getByText("週三 13:20 工程三館")).toBeInTheDocument();
  });

  it("renders pin icon on pinned announcements in the rail", () => {
    renderPanel(classroomWith({ announcements: [announcement("p", true)] }));
    const pinnedBtn = screen.getByRole("button", { name: /公告 p/ });
    expect(pinnedBtn.querySelector("svg[aria-hidden='true']")).toBeInTheDocument();
  });

  it("omits the side announcements rail when hideAnnouncementsRail is true", () => {
    render(
      <StudentExamsPanel
        classroom={classroomWith({ announcements: [announcement("p", true)] })}
        myResults={[]}
        nowMs={NOW}
        hideAnnouncementsRail
        onEnterExam={vi.fn()}
        onPreviewExam={vi.fn()}
        onViewAllAnnouncements={vi.fn()}
        onViewAnnouncement={vi.fn()}
      />,
    );
    expect(screen.queryByRole("complementary", { name: "公告" })).not.toBeInTheDocument();
  });
});
