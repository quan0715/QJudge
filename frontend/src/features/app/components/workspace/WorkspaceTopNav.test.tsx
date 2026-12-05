import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassroomDetailScreen from "@/features/classroom/screens/ClassroomDetailScreen";
import ClassroomLandingScreen from "@/features/classroom/screens/ClassroomLandingScreen";
import { WorkspaceTopNav } from "./WorkspaceTopNav";

const mocks = vi.hoisted(() => ({
  getClassroom: vi.fn(),
  getClassroomMyResults: vi.fn(),
  getClassrooms: vi.fn(),
  createClassroom: vi.fn(),
  user: {
    id: 7,
    username: "wang",
    role: "teacher",
    profile: { display_name: "王小明", avatar_url: null },
  } as Record<string, unknown>,
}));

// A stable `t` identity, as in production; the global mock returns a new one per render.
vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string | Record<string, unknown>) =>
    typeof fallback === "string" ? fallback : key;
  const value = { t, i18n: { language: "zh-TW" } };
  return { useTranslation: () => value, initReactI18next: { type: "3rdParty", init: () => {} } };
});
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: mocks.getClassroom,
  getClassroomMyResults: mocks.getClassroomMyResults,
  getClassrooms: mocks.getClassrooms,
  createClassroom: mocks.createClassroom,
  deleteClassroom: vi.fn(),
  deleteAnnouncement: vi.fn(),
}));
vi.mock("@/infrastructure/browser/lastClassroom", () => ({
  rememberLastClassroom: vi.fn(),
  forgetLastClassroom: vi.fn(),
  readLastClassroomId: () => null,
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/features/app/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({ left: { open: vi.fn() } }),
}));
vi.mock("@/features/app/contexts/PageHeaderActionsContext", () => ({
  usePageHeaderActionsSlot: () => null,
}));
vi.mock("@/shared/contexts/PageContextProvider", () => ({ usePublishPageContext: () => {} }));
// This suite mounts the legacy navigation directly. The teacher page owns its own toolbar.
vi.mock("./TeacherWorkspaceChrome", () => ({
  TeacherWorkspaceFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  StandaloneWorkspaceTopBar: () => null,
  TeacherBrand: () => null,
  TeacherClassroomSwitcher: () => null,
  TeacherWorkspaceActions: () => null,
}));
vi.mock("@/features/app/components/UserMenu", () => ({ UserMenu: () => null }));
vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({
  AiAssistantNavButton: () => null,
}));
vi.mock("@/shared/brand/BrandLockup", () => ({ BrandLockup: () => null }));
vi.mock("@/features/contest/hooks", () => ({
  useContestRuntimeMode: () => ({ isRuntime: false, isPreview: false }),
}));
vi.mock("@/features/contest/contexts", () => ({ useOptionalContest: () => null }));
vi.mock("@/features/contest/contexts/ContestContext", () => ({ useContest: () => ({}) }));
vi.mock("@/features/contest/hooks/useContestTimers", () => ({ useContestTimers: () => ({}) }));
vi.mock("@/features/contest/components/modals/ExamModeMonitorModal", () => ({
  ExamModeMonitorModal: () => null,
}));
vi.mock("@/features/contest/contexts/ExamMonitoringStatusContext", () => ({
  useExamMonitoringStatus: () => null,
}));
vi.mock("@/features/classroom/components/ClassroomAdminLayout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/classroom/components/ClassroomAdminLayout")>();
  return {
    ...actual,
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});
vi.mock("@/features/classroom/screens/panels/MembersPanel", () => ({ MembersPanel: () => null }));
vi.mock("@/features/classroom/screens/panels/GradebookPanel", () => ({ GradebookPanel: () => null }));
vi.mock("@/features/classroom/components/AnnouncementModal", () => ({ AnnouncementModal: () => null }));
vi.mock("@/features/classroom/components/AnnouncementViewModal", () => ({
  AnnouncementViewModal: () => null,
}));
vi.mock("@/features/classroom/components/CreateContestModal", () => ({ default: () => null }));
vi.mock("@/features/classroom/components/ClassroomSettingsModal", () => ({
  ClassroomSettingsModal: () => null,
}));

const row = (id: string, name: string, role: string) => ({
  id,
  name,
  description: "",
  ownerUsername: "wang",
  memberCount: 0,
  isArchived: false,
  currentUserRole: role,
  icon: "",
  coverUrl: "",
  createdAt: "2026-01-01T00:00:00Z",
});

const detail = (id: string, name: string) => ({
  ...row(id, name, "owner"),
  description: `${name}簡介`,
  members: [],
  announcements: [],
  contests: [],
  updatedAt: "t",
});

const names: Record<string, string> = { a: "資料結構", b: "演算法" };

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <WorkspaceTopNav showSidebarControl={false} />
      <Routes>
        <Route path="/classrooms" element={<ClassroomLandingScreen />} />
        <Route path="/classrooms/:classroomId" element={<ClassroomDetailScreen />} />
        <Route path="/question-banks" element={<div>題庫列表</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("WorkspaceTopNav classroom switcher", () => {
  beforeEach(() => {
    mocks.getClassroom.mockReset();
    mocks.getClassroomMyResults.mockReset();
    mocks.getClassroomMyResults.mockResolvedValue([]);
    mocks.getClassrooms.mockReset();
    mocks.getClassroom.mockImplementation(async (id: string) => detail(id, names[id]));
    // Unsorted on purpose: the switcher lists by role.
    mocks.getClassrooms.mockResolvedValue([row("b", "演算法", "member"), row("a", "資料結構", "owner")]);
  });

  it("switches to another classroom and leaves nothing of the previous one", async () => {
    renderAt("/classrooms/a");
    expect(await screen.findByText("資料結構簡介")).toBeInTheDocument();
    expect(mocks.getClassrooms).toHaveBeenCalledWith("mine");

    fireEvent.click(await screen.findByRole("button", { name: "資料結構" }));
    const entries = screen
      .getAllByRole("button")
      .filter((el) => el.hasAttribute("data-entry"))
      .map((el) => el.textContent);
    expect(entries[0]).toContain("資料結構");
    expect(entries[1]).toContain("演算法");
    fireEvent.click(screen.getByRole("button", { name: /演算法/ }));

    await waitFor(() => expect(screen.getByText("演算法簡介")).toBeInTheDocument());
    expect(screen.queryByText("資料結構簡介")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "演算法" })).toBeInTheDocument();
    expect(mocks.getClassroom).toHaveBeenLastCalledWith("b");
  });

  it("stays in the header outside a classroom, labelled with the user's name", async () => {
    renderAt("/question-banks");
    const trigger = await screen.findByRole("button", { name: "王小明" });
    await waitFor(() => expect(mocks.getClassrooms).toHaveBeenCalledWith("mine"));
    fireEvent.click(trigger);
    const panel = screen.getByRole("link", { name: "我的題庫" }).closest("[id]") as HTMLElement;
    expect(within(panel).getByRole("button", { name: /資料結構/ })).toBeInTheDocument();
    expect(mocks.getClassroom).not.toHaveBeenCalled();
  });

  it("creates a classroom from the switcher and enters it", async () => {
    mocks.createClassroom.mockResolvedValue(row("n", "新教室", "owner"));
    names.n = "新教室";
    renderAt("/question-banks");
    fireEvent.click(await screen.findByRole("button", { name: "王小明" }));
    fireEvent.click(screen.getByRole("button", { name: "建立教室" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: /名稱/ }), {
      target: { value: "新教室" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /建立/ }));
    await waitFor(() => expect(mocks.createClassroom).toHaveBeenCalledWith({ name: "新教室", description: "" }));
    await waitFor(() => expect(screen.getByText("新教室簡介")).toBeInTheDocument());
  });

  it("keeps a single create form on the teacher's empty landing", async () => {
    mocks.getClassrooms.mockResolvedValue([]);
    renderAt("/classrooms");
    fireEvent.click(await screen.findByRole("button", { name: "建立教室" }));
    expect(screen.getAllByTestId("create-classroom-name")).toHaveLength(1);
  });

  it("shows the classroom's mark before its name loads, and the contest trail beside it", async () => {
    mocks.getClassroom.mockReturnValue(new Promise(() => {}));
    mocks.getClassrooms.mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter initialEntries={["/classrooms/a/contest/c1"]}>
        <WorkspaceTopNav showSidebarControl={false} />
      </MemoryRouter>,
    );
    const trigger = screen.getByTestId("classroom-switcher-trigger");
    expect(trigger.querySelector("svg[role='img']")).not.toBeNull();
    expect(screen.getByText("/")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Contest" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
  });

  it("shows classroom tabs on /classrooms/:id only after classroom role loads", async () => {
    mocks.getClassroom.mockReturnValueOnce(new Promise(() => {}));
    mocks.getClassrooms.mockResolvedValueOnce([]);
    const first = render(
      <MemoryRouter initialEntries={["/classrooms/a"]}>
        <WorkspaceTopNav showSidebarControl={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
    first.unmount();

    render(
      <MemoryRouter initialEntries={["/classrooms/a"]}>
        <WorkspaceTopNav showSidebarControl={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "考試" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "成績總表" })).toBeInTheDocument();
    expect(screen.getByTestId("classroom-settings-gear")).toBeInTheDocument();
  });

  it("hides classroom tabs on contest routes and question banks", async () => {
    const contestView = render(
      <MemoryRouter initialEntries={["/classrooms/a/contest/c1"]}>
        <WorkspaceTopNav showSidebarControl={false} />
      </MemoryRouter>,
    );
    await screen.findByRole("button", { name: "資料結構" });
    expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();
    contestView.unmount();

    renderAt("/question-banks");
    await screen.findByRole("button", { name: "王小明" });
    expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
  });
});
