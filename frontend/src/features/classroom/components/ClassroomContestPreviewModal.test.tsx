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

    fireEvent.click(screen.getByRole("button", { name: "前往考試" }));
    expect(onEnterContest).toHaveBeenCalledWith("ex-1");

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
