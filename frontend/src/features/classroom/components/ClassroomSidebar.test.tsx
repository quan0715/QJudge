import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { AppShellSidebarContext } from "@/shared/ui/kit/AppShellSidebarContext";
import { ClassroomSidebar } from "./ClassroomSidebar";

const mocks = vi.hoisted(() => ({
  role: "teacher" as "teacher" | "admin" | "student",
  switcherProps: null as Record<string, unknown> | null,
}));

vi.mock("react-i18next", () => {
  const t = (_key: string, fallback?: string) => fallback ?? _key;
  const value = { t, i18n: { language: "zh-TW" } };
  return { useTranslation: () => value, initReactI18next: { type: "3rdParty", init: () => {} } };
});

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: mocks.role } }),
}));

vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherClassroomSwitcher: (props: Record<string, unknown>) => {
    mocks.switcherProps = props;
    return (
      <div
        data-testid="switcher-stub"
        data-compact={String(Boolean(props.compact))}
        data-label={String(props.triggerLabel ?? "")}
      />
    );
  },
}));

vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({
  AiAssistantNavButton: ({ row }: { row?: { compact?: boolean } }) => (
    <button type="button" data-testid="ai-stub" data-compact={String(Boolean(row?.compact))}>
      AI 助教
    </button>
  ),
}));

vi.mock("@/features/app/components/workspace/SidebarAccount", () => ({
  SidebarAccount: ({ compact }: { compact: boolean }) => (
    <div data-testid="account-stub" data-compact={String(compact)} />
  ),
}));

const classroom: ClassroomDetail = {
  id: "c1",
  name: "資料結構",
  description: "115 上學期",
  ownerUsername: "teacher",
  memberCount: 25,
  isArchived: false,
  currentUserRole: "owner",
  icon: "code",
  coverUrl: "",
  createdAt: "2026-01-01T00:00:00Z",
  inviteCode: "QJ2026",
  inviteCodeEnabled: true,
  members: [
    { userId: 1, username: "s1", email: "s1@example.com", role: "student", joinedAt: "2026-01-01T00:00:00Z" },
    { userId: 2, username: "s2", email: "s2@example.com", role: "student", joinedAt: "2026-01-01T00:00:00Z" },
  ],
  contests: [{}, {}, {}] as ClassroomDetail["contests"],
  announcements: [
    {
      id: "a1",
      title: "一般公告",
      content: "",
      isPinned: false,
      createdByUsername: "teacher",
      createdAt: "2026-01-02T00:00:00Z",
      updatedAt: "2026-01-02T00:00:00Z",
    },
    {
      id: "a2",
      title: "置頂公告",
      content: "",
      isPinned: true,
      createdByUsername: "teacher",
      createdAt: "2026-01-03T00:00:00Z",
      updatedAt: "2026-01-03T00:00:00Z",
    },
  ],
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderSidebar({
  active = "exams",
  isPrivileged = true,
  collapsed = false,
  onCreateExam = vi.fn(),
  onViewAnnouncement = vi.fn(),
}: {
  active?: "exams" | "announcements" | "members" | "gradebook" | "settings";
  isPrivileged?: boolean;
  collapsed?: boolean;
  onCreateExam?: () => void;
  onViewAnnouncement?: (a: ClassroomDetail["announcements"][number]) => void;
} = {}) {
  return render(
    <MemoryRouter>
      <AppShellSidebarContext.Provider value={{ hasSidebar: true, collapsed, toggle: vi.fn() }}>
        <ClassroomSidebar
          classroom={classroom}
          active={active}
          isPrivileged={isPrivileged}
          onCreateExam={onCreateExam}
          onViewAnnouncement={onViewAnnouncement}
        />
      </AppShellSidebarContext.Provider>
    </MemoryRouter>,
  );
}

describe("ClassroomSidebar", () => {
  beforeEach(() => {
    mocks.role = "teacher";
    mocks.switcherProps = null;
  });

  it("renders Course Dossier cover, flush quick create entry, and hairline nav without description or invite code", () => {
    const onCreateExam = vi.fn();
    renderSidebar({ active: "announcements", isPrivileged: true, collapsed: false, onCreateExam });

    expect(screen.getByRole("heading", { level: 1, name: "資料結構" })).toBeInTheDocument();
    expect(screen.queryByText("115 上學期")).toBeNull();
    expect(screen.queryByText("QJ2026")).toBeNull();
    expect(screen.getByTestId("switcher-stub")).toHaveAttribute("data-label", "切換教室");

    fireEvent.click(screen.getByTestId("classroom-create-contest-btn"));
    expect(onCreateExam).toHaveBeenCalledTimes(1);

    const examsLink = screen.getByRole("link", { name: "考試" });
    const announcementsLink = screen.getByRole("link", { name: "公告" });
    const membersLink = screen.getByRole("link", { name: "成員" });
    const gradebookLink = screen.getByRole("link", { name: "成績總表" });
    const banksLink = screen.getByRole("link", { name: "題庫" });
    const settingsLink = screen.getByTestId("classroom-settings-gear");

    expect(examsLink).toHaveAttribute("href", "/classrooms/c1");
    expect(announcementsLink).toHaveAttribute("aria-current", "page");
    expect(examsLink).toHaveTextContent("考試");
    expect(examsLink).not.toHaveTextContent("3");
    expect(announcementsLink).toHaveTextContent("公告");
    expect(announcementsLink).not.toHaveTextContent("2");
    expect(membersLink).toHaveTextContent("成員");
    expect(membersLink).not.toHaveTextContent("2");
    expect(gradebookLink).toHaveAttribute("href", "/classrooms/c1?panel=gradebook");
    expect(banksLink).toHaveAttribute("href", "/question-banks");
    expect(settingsLink).toHaveAttribute("href", "/classrooms/c1/settings");
  });

  it("renders student dossier cover and latest pinned-first announcements without teacher controls", () => {
    mocks.role = "student";
    const onViewAnnouncement = vi.fn();
    renderSidebar({ active: "exams", isPrivileged: false, onViewAnnouncement });

    expect(screen.getByRole("heading", { level: 1, name: "資料結構" })).toBeInTheDocument();
    expect(screen.queryByTestId("classroom-create-contest-btn")).toBeNull();
    expect(screen.queryByText("QJ2026")).toBeNull();
    expect(screen.queryByRole("link", { name: "成績總表" })).toBeNull();
    expect(screen.queryByRole("link", { name: "題庫" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();

    const announcementRegion = screen.getByRole("region", { name: "最新公告" });
    const buttons = announcementRegion.querySelectorAll("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveTextContent("置頂公告");
    fireEvent.click(buttons[0]);
    expect(onViewAnnouncement).toHaveBeenCalledWith(classroom.announcements[1]);
  });

  it("collapses into an icon rail with compact switcher, quick-create icon, and right-opening menu", () => {
    const onCreateExam = vi.fn();
    renderSidebar({ active: "members", isPrivileged: true, collapsed: true, onCreateExam });

    expect(screen.queryByRole("heading")).toBeNull();
    fireEvent.click(screen.getByTestId("classroom-sidebar-create-btn"));
    expect(onCreateExam).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("link", { name: "考試" })).toHaveAttribute("title", "考試");
    expect(screen.getByRole("link", { name: "成員" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("classroom-settings-gear")).toHaveAttribute("title", "教室設定");
    expect(screen.getByTestId("switcher-stub")).toHaveAttribute("data-compact", "true");
    expect(mocks.switcherProps?.side).toBe("right");
    expect(screen.getByTestId("account-stub")).toHaveAttribute("data-compact", "true");
    expect(screen.getByTestId("ai-stub")).toHaveAttribute("data-compact", "true");
  });
});
