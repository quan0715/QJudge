import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { ClassroomContestPreviewModal } from "./ClassroomContestPreviewModal";

const contest: BoundContest = {
  contestId: "ex-1",
  contestName: "期末演算法",
  contestDescription: "請攜帶學生證",
  contestStatus: "published",
  contestType: "coding",
  contestStartTime: "2026-12-10T09:00:00Z",
  contestEndTime: "2026-12-10T12:00:00Z",
  contestOwnerUsername: "teacher",
  participantCount: 42,
  submittedCount: null,
  resultsPublished: false,
  boundAt: "2026-12-01T00:00:00Z",
};

describe("ClassroomContestPreviewModal", () => {
  it("uses exam terminology and handles enter and cancel actions", () => {
    const onClose = vi.fn();
    const onEnterContest = vi.fn();
    render(
      <ClassroomContestPreviewModal
        contest={contest}
        nowMs={Date.parse("2026-12-09T00:00:00Z")}
        open
        onClose={onClose}
        onEnterContest={onEnterContest}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("期末演算法");
    expect(dialog).toHaveTextContent("考試");
    expect(dialog).toHaveTextContent("請攜帶學生證");
    expect(dialog).not.toHaveTextContent("競賽");
    expect(dialog).toHaveTextContent("程式");

    fireEvent.click(screen.getByRole("button", { name: "前往考試" }));
    expect(onEnterContest).toHaveBeenCalledWith("ex-1");

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  const ended = { ...contest, resultsPublished: true };
  const after = Date.parse("2026-12-11T00:00:00Z");

  it("opens the report instead of the exam once a taken exam's results are out", () => {
    const onEnterContest = vi.fn();
    const onOpenReport = vi.fn();
    render(
      <ClassroomContestPreviewModal
        contest={ended}
        result={{ contestId: "ex-1", submitted: true, score: 80, maxScore: 100 }}
        nowMs={after}
        open
        onClose={vi.fn()}
        onEnterContest={onEnterContest}
        onOpenReport={onOpenReport}
      />,
    );
    expect(screen.getByText("成績已公布")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "前往考試" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看成績報告" }));
    expect(onOpenReport).toHaveBeenCalledWith("ex-1");
    expect(onEnterContest).not.toHaveBeenCalled();
  });

  it("keeps 前往考試 for a student who did not take the published exam", () => {
    render(
      <ClassroomContestPreviewModal
        contest={ended}
        result={{ contestId: "ex-1", submitted: false, score: null, maxScore: 100 }}
        nowMs={after}
        open
        onClose={vi.fn()}
        onEnterContest={vi.fn()}
        onOpenReport={vi.fn()}
      />,
    );
    expect(screen.getByText("未參加")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "前往考試" })).toBeInTheDocument();
  });

  it("names the status like the class list while results wait", () => {
    render(
      <ClassroomContestPreviewModal
        contest={contest}
        result={{ contestId: "ex-1", submitted: true, score: null, maxScore: null }}
        nowMs={after}
        open
        onClose={vi.fn()}
        onEnterContest={vi.fn()}
      />,
    );
    expect(screen.getByText("成績未公布")).toBeInTheDocument();
  });
});

it("opens an individual zero-score report only after judging finishes", () => {
  const props = {
    contest: { ...contest, individualDurationMinutes: 45 },
    nowMs: Date.parse("2026-12-10T10:00:00Z"),
    open: true, onClose: vi.fn(), onEnterContest: vi.fn(), onOpenReport: vi.fn(),
  };
  const result = { contestId: "ex-1", submitted: true, maxScore: 100 };
  const { rerender } = render(
    <ClassroomContestPreviewModal {...props} result={{ ...result, score: null, judging: true }} />,
  );
  expect(screen.getByText("評測中")).toBeVisible();
  expect(screen.queryByRole("button", { name: "查看成績報告" })).toBeNull();
  rerender(<ClassroomContestPreviewModal {...props} result={{ ...result, score: 0 }} />);
  fireEvent.click(screen.getByRole("button", { name: "查看成績報告" }));
  expect(props.onOpenReport).toHaveBeenCalledWith("ex-1");
});
