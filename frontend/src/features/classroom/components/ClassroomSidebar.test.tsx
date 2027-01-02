import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { AppShellSidebarContext } from "@popcornt/ui";
import { CreationContext } from "@/features/app/components/workspace/useClassroomCreation";
import { ClassroomSidebar, ClassroomSidebarTitle } from "./ClassroomSidebar";

const mocks = vi.hoisted(() => ({
  role: "teacher" as "teacher" | "admin" | "student",
  startCreation: vi.fn(),
}));

vi.mock("react-i18next", () => {
  const t = (_key: string, fallback?: string) => fallback ?? _key;
  const value = { t, i18n: { language: "zh-TW" } };
  return { useTranslation: () => value, initReactI18next: { type: "3rdParty", init: () => {} } };
});

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: mocks.role } }),
}));

vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassrooms: async () => [{ id: "c2", name: "演算法", currentUserRole: "owner" }],
}));
vi.mock("@/features/chatbot/components/chat-ui/QJudgeChatPanel", () => ({ QJudgeChatPanel: () => null }));
vi.mock("@/features/chatbot/components/workspace/WorkspaceShell", () => ({ WorkspaceShell: () => null }));

vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({
  AiAssistantNavButton: ({ row }: { row?: { compact?: boolean } }) => (
    <button type="button" data-testid="ai-stub" data-compact={String(Boolean(row?.compact))}>
      小米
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

function Location() {
  return <output>{useLocation().pathname}</output>;
}

function renderSidebar({
  active = "exams",
  isPrivileged = true,
  collapsed = false,
  role = classroom.currentUserRole,
  closeDrawer,
  onViewAnnouncement = vi.fn(),
}: {
  active?: "exams" | "announcements" | "members" | "gradebook" | "settings";
  isPrivileged?: boolean;
  collapsed?: boolean;
  role?: ClassroomDetail["currentUserRole"];
  closeDrawer?: () => void;
  onViewAnnouncement?: (a: ClassroomDetail["announcements"][number]) => void;
} = {}) {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <CreationContext.Provider value={mocks.startCreation}>
          <AppShellSidebarContext.Provider value={{ hasSidebar: true, collapsed, toggle: vi.fn() }}>
            {(!collapsed || closeDrawer) && (
              <ClassroomSidebarTitle
                classroom={{ ...classroom, currentUserRole: role }}
                active={active}
                isPrivileged={isPrivileged}
                closeDrawer={closeDrawer}
              />
            )}
            <ClassroomSidebar
              classroom={{ ...classroom, currentUserRole: role }}
              active={active}
              isPrivileged={isPrivileged}
              closeDrawer={closeDrawer}
              onViewAnnouncement={onViewAnnouncement}
            />
          </AppShellSidebarContext.Provider>
        </CreationContext.Provider>
      </QueryClientProvider>
      <Location />
    </MemoryRouter>,
  );
}

describe("ClassroomSidebar", () => {
  beforeEach(() => {
    mocks.role = "teacher";
    mocks.startCreation.mockClear();
  });

  it("uses the course heading as the only switcher and keeps classroom links separate from tools", () => {
    renderSidebar({ active: "announcements" });

    const title = screen.getByRole("heading", { level: 1, name: "資料結構" });
    expect(within(title).getByRole("button", { name: "資料結構" })).toHaveAttribute("aria-haspopup", "menu");
    expect(screen.getAllByText("資料結構")).toHaveLength(1);
    expect(screen.queryByText("115 上學期")).toBeNull();
    expect(screen.queryByText("QJ2026")).toBeNull();
    expect(screen.queryByTestId("classroom-create-contest-btn")).toBeNull();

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
    expect(screen.getByRole("list")).toContainElement(settingsLink);
    expect(screen.getByRole("list")).not.toContainElement(banksLink);
  });

  it("renders the student switcher and latest pinned-first announcements without teacher controls", () => {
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

  it("keeps a named switcher and links, without a separate create action, in the rail", () => {
    renderSidebar({ active: "members", collapsed: true });

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByTestId("classroom-sidebar-create-btn")).toBeNull();
    expect(screen.getByTestId("classroom-switcher-trigger")).toHaveAccessibleName("資料結構");
    expect(screen.getByRole("link", { name: "考試" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "成員" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("classroom-settings-gear")).toHaveAccessibleName("教室設定");
    expect(screen.getByTestId("account-stub")).toHaveAttribute("data-compact", "true");
    expect(screen.getByTestId("ai-stub")).toHaveAttribute("data-compact", "true");
  });

  it("shows grades but no settings for a classroom assistant", () => {
    renderSidebar({ role: "manager" });
    expect(screen.getByRole("link", { name: "成績總表" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "教室設定" })).toBeNull();
  });

  it("opens settings from the drawer even with a collapsed desktop preference", () => {
    const closeDrawer = vi.fn();
    renderSidebar({ active: "settings", role: "platform_admin", collapsed: true, closeDrawer });
    expect(screen.getByText("資料結構")).toBeVisible();
    expect(screen.queryByTestId("account-stub")).toBeNull();
    expect(screen.queryByTestId("ai-stub")).toBeNull();
    const settings = screen.getByRole("link", { name: "教室設定" });
    expect(settings).toHaveAttribute("aria-current", "page");
    fireEvent.click(settings);
    expect(screen.getByRole("status")).toHaveTextContent("/classrooms/c1/settings");
    expect(closeDrawer).toHaveBeenCalledOnce();
  });

  it.each([true, false])("switches to a different classroom from the title or icon (collapsed=%s)", async (collapsed) => {
    renderSidebar({ collapsed });
    fireEvent.keyDown(screen.getByTestId("classroom-switcher-trigger"), { key: "Enter" });
    fireEvent.click(await screen.findByText("演算法"));
    expect(screen.getByRole("status")).toHaveTextContent("/classrooms/c2");
  });

  it("closes the drawer before starting classroom creation", async () => {
    const closeDrawer = vi.fn();
    renderSidebar({ closeDrawer });
    fireEvent.keyDown(screen.getByTestId("classroom-switcher-trigger"), { key: "Enter" });
    fireEvent.click(await screen.findByTestId("classroom-switcher-create"));
    expect(closeDrawer).toHaveBeenCalledBefore(mocks.startCreation);
    expect(mocks.startCreation).toHaveBeenCalledOnce();
  });
});
