import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClassroomAnnouncement } from "@/core/entities/classroom.entity";
import { AnnouncementSection } from "./AnnouncementSection";

const makeAnnouncement = (id: string, overrides: Partial<ClassroomAnnouncement> = {}): ClassroomAnnouncement => ({
  id,
  title: `公告 ${id}`,
  content: "**重要**：請同學準時出席",
  isPinned: false,
  createdByUsername: "teacher",
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...overrides,
});

describe("AnnouncementSection", () => {
  it("groups pinned and regular announcements without redundant announcement tags", () => {
    const onView = vi.fn();
    render(
      <AnnouncementSection
        announcements={[
          makeAnnouncement("pinned-1", { isPinned: true }),
          makeAnnouncement("reg-1"),
        ]}
        isPrivileged={false}
        groupPinned
        hideHeader
        onCreateClick={vi.fn()}
        onView={onView}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "置頂公告" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "全部公告" })).toBeInTheDocument();
    expect(screen.getAllByText("重要：請同學準時出席")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /公告 pinned-1/ }));
    expect(onView).toHaveBeenCalledWith(expect.objectContaining({ id: "pinned-1" }));
  });

  it("shows create button for privileged users when header is visible and hides it for students", () => {
    const onCreateClick = vi.fn();
    const { rerender } = render(
      <AnnouncementSection
        announcements={[]}
        isPrivileged
        onCreateClick={onCreateClick}
        onView={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "createAnnouncement" }));
    expect(onCreateClick).toHaveBeenCalledOnce();

    rerender(
      <AnnouncementSection
        announcements={[]}
        isPrivileged={false}
        onCreateClick={onCreateClick}
        onView={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "createAnnouncement" })).toBeNull();
  });
});
