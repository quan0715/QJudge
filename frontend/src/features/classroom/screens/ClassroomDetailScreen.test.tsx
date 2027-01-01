import { useLayoutEffect } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ClassroomDetailScreen from "./ClassroomDetailScreen";

const mocks = vi.hoisted(() => ({
  getClassroom: vi.fn(),
  addMembers: vi.fn(),
  getClassroomMyResults: vi.fn(),
  deleteClassroom: vi.fn(),
  updateClassroom: vi.fn(),
  rememberLastClassroom: vi.fn(),
  forgetLastClassroom: vi.fn(),
  showToast: vi.fn(),
  lastState: undefined as unknown,
  searchHistory: [] as string[],
}));

// A stable `t` identity, as in production; the global mock returns a new one per render.
vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "white" }),
}));

vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string | Record<string, unknown>) =>
    typeof fallback === "string" ? fallback : key;
  const value = { t, i18n: { language: "zh-TW" } };
  return { useTranslation: () => value, initReactI18next: { type: "3rdParty", init: () => {} } };
});
vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({
  getClassroom: mocks.getClassroom,
  addMembers: mocks.addMembers,
  getClassroomMyResults: mocks.getClassroomMyResults,
  deleteClassroom: mocks.deleteClassroom,
  updateClassroom: mocks.updateClassroom,
  deleteAnnouncement: vi.fn(),
}));
vi.mock("@/infrastructure/browser/lastClassroom", () => ({
  rememberLastClassroom: mocks.rememberLastClassroom,
  forgetLastClassroom: mocks.forgetLastClassroom,
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 7, role: "teacher" } }),
}));
vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));
vi.mock("./panels/MembersPanel", () => ({ MembersPanel: () => <div data-testid="members-panel" /> }));
vi.mock("./panels/GradebookPanel", () => ({ GradebookPanel: () => <div data-testid="gradebook-panel" /> }));
vi.mock("../components/AnnouncementSection", () => ({
  AnnouncementSection: () => <div data-testid="announcements-panel" />,
}));
vi.mock("../components/AnnouncementModal", () => ({ AnnouncementModal: () => null }));
vi.mock("../components/AnnouncementViewModal", () => ({ AnnouncementViewModal: () => null }));
vi.mock("@/features/classroom/components/CreateContestModal", () => ({
  default: ({ classroomId }: { classroomId: string }) => <div role="dialog">{classroomId}</div>,
}));
vi.mock("@/features/app/components/MainLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="student-layout">{children}</div>,
}));
vi.mock("@/features/app/components/workspace/TeacherWorkspaceChrome", () => ({
  TeacherWorkspaceFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TeacherBrand: () => null, TeacherClassroomSwitcher: () => null,
  TeacherWorkspaceActions: () => null,
}));
vi.mock("@/features/app/components/workspace/SidebarAccount", () => ({
  SidebarAccount: () => null,
}));
vi.mock("@/features/app/components/workspace/AiAssistantNavButton", () => ({
  AiAssistantNavButton: () => null,
}));

const detail = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  name: "資料結構",
  ownerUsername: "teacher",
  description: "",
  coverUrl: null,
  isArchived: false,
  currentUserRole: "owner",
  members: [],
  announcements: [],
  contests: [],
  updatedAt: "t",
  ...over,
});

const endedPublishedContest = {
  contestId: "ex1",
  contestName: "期中考",
  contestDescription: "",
  contestStatus: "published",
  contestType: "coding",
  contestStartTime: "2020-01-01T00:00:00Z",
  contestEndTime: "2020-01-01T02:00:00Z",
  contestOwnerUsername: "teacher",
  participantCount: 10,
  submittedCount: 5,
  resultsPublished: true,
  boundAt: "2020-01-01T00:00:00Z",
};

const Where = () => {
  const loc = useLocation();
  useLayoutEffect(() => {
    mocks.lastState = loc.state;
  }, [loc.state]);
  return <div data-testid="where">{loc.pathname}</div>;
};

const SearchProbe = () => {
  const loc = useLocation();
  useLayoutEffect(() => {
    mocks.searchHistory.push(loc.search);
  }, [loc.search]);
  return <div data-testid="search">{loc.search}</div>;
};

const renderScreen = (initialEntry = "/classrooms/c1") =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <SearchProbe />
      <Routes>
        <Route path="/classrooms/:classroomId" element={<ClassroomDetailScreen />} />
        <Route path="/classrooms/:classroomId/settings" element={<ClassroomDetailScreen />} />
        <Route path="/classrooms" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("ClassroomDetailScreen", () => {
  beforeEach(() => {
    Object.values(mocks).forEach(
      (m) => typeof m === "function" && "mockReset" in m && (m as ReturnType<typeof vi.fn>).mockReset(),
    );
    mocks.getClassroomMyResults.mockResolvedValue([]);
    mocks.lastState = undefined;
    mocks.searchHistory = [];
  });

  it("remembers the classroom after a successful load and displays a single teacher navigation and classroom heading", async () => {
    mocks.getClassroom.mockResolvedValue(detail());
    renderScreen();
    expect(await screen.findByRole("button", { name: "建立考試" })).toBeInTheDocument();
    expect(mocks.rememberLastClassroom).toHaveBeenCalledWith(7, "c1");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("link", { name: "成員" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "資料結構" })).toBeInTheDocument();
    expect(screen.queryByTestId("student-layout")).toBeNull();
  });

  it.each(["expanded", "rail", "mobile"])("keeps a single working create action on the exams page (%s)", async (mode) => {
    const original = window.matchMedia;
    vi.mocked(window.localStorage.getItem).mockReturnValue("false");
    if (mode === "mobile") {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        media: query, matches: query.includes("672px"), addEventListener: vi.fn(), removeEventListener: vi.fn(),
      }));
    }
    try {
      mocks.getClassroom.mockResolvedValue(detail());
      renderScreen();
      await screen.findByTestId("classroom-create-contest-btn");
      if (mode === "rail") {
        fireEvent.click(screen.getByRole("button", { name: "收合側欄" }));
        expect(screen.getByRole("button", { name: "展開側欄" })).toBeVisible();
      }
      if (mode === "expanded") expect(screen.getByRole("heading", { name: "考試", level: 2 })).toBeVisible();
      const action = screen.getByRole("button", { name: "建立考試" });
      expect(action.closest("header")).toBeInTheDocument();
      if (mode === "mobile") {
        fireEvent.click(screen.getByRole("button", { name: "開啟選單" }));
        expect(screen.getByRole("link", { name: "考試" })).toBeInTheDocument();
        expect(screen.getAllByTestId("classroom-create-contest-btn")).toHaveLength(1);
        fireEvent.click(screen.getByRole("link", { name: "考試" }));
        expect(screen.queryByRole("link", { name: "考試" })).toBeNull();
      }
      fireEvent.click(action);
      expect(screen.getByRole("dialog")).toHaveTextContent("c1");
    } finally {
      window.matchMedia = original;
      vi.mocked(window.localStorage.getItem).mockReset();
    }
  });

  it("replaces exam creation with the announcement action and hides both on members", async () => {
    mocks.getClassroom.mockResolvedValue(detail());
    renderScreen();
    fireEvent.click(await screen.findByRole("link", { name: "公告" }));
    expect(await screen.findByTestId("classroom-create-announcement-btn")).toBeInTheDocument();
    expect(screen.queryByTestId("classroom-create-contest-btn")).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "成員" }));
    expect(await screen.findByRole("button", { name: "addMembers" })).toBeInTheDocument();
    expect(screen.queryByTestId("classroom-create-announcement-btn")).toBeNull();
    expect(screen.queryByTestId("classroom-create-contest-btn")).toBeNull();
  });

  it("student lands on student exams panel and loads my-results once", async () => {
    mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "member", contests: [endedPublishedContest] }));
    mocks.getClassroomMyResults.mockResolvedValue([
      { contestId: "ex1", submitted: true, score: 86, maxScore: 100 },
    ]);
    renderScreen();
    expect(await screen.findByText("期中考")).toBeInTheDocument();
    expect(await screen.findByText("86")).toBeInTheDocument();
    expect(screen.queryByTestId("student-layout")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "資料結構" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "考試" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "公告" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "成員" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "成績總表" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();
    expect(mocks.getClassroomMyResults).toHaveBeenCalledTimes(1);
    expect(mocks.getClassroomMyResults).toHaveBeenCalledWith("c1");
    expect(screen.queryByRole("button", { name: "建立考試" })).toBeNull();
  });

  it("picks up a fixed exam's release without reloading after an early hand-in", async () => {
    vi.useFakeTimers();
    try {
      const contest = {
        ...endedPublishedContest, automaticResults: true, resultsPublished: false,
        contestEndTime: new Date(Date.now() + 5000).toISOString(),
      };
      mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "member", contests: [contest] }));
      const row = { contestId: "ex1", submitted: true, score: null, maxScore: null };
      mocks.getClassroomMyResults
        .mockResolvedValueOnce([row])
        .mockResolvedValueOnce([{ ...row, judging: true }])
        .mockResolvedValue([{ ...row, score: 86, maxScore: 100 }]);
      await act(async () => { renderScreen(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
      expect(mocks.getClassroomMyResults).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1001); });
      expect(screen.getByText("評測中")).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(screen.getByText("86")).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(mocks.getClassroomMyResults).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refreshes pending individual results until the final score arrives", async () => {
    const contest = { ...endedPublishedContest, individualDurationMinutes: 3, resultsPublished: false };
    mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "member", contests: [contest] }));
    mocks.getClassroomMyResults
      .mockResolvedValueOnce([{ contestId: "ex1", submitted: true, judging: true, score: null, maxScore: null }])
      .mockResolvedValue([{ contestId: "ex1", submitted: true, judging: false, score: 0, maxScore: 100 }]);
    vi.useFakeTimers();
    try {
      await act(async () => { renderScreen(); });
      expect(screen.getByText("評測中")).toBeVisible();
      expect(screen.queryByText("未參加")).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(screen.getByText("0")).toBeVisible();
      expect(screen.queryByText("評測中")).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(mocks.getClassroomMyResults).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("teacher lands on teacher exams panel and omits student/TA member counts in the header", async () => {
    mocks.getClassroom.mockResolvedValue(
      detail({
        currentUserRole: "owner",
        description: "115 上學期",
        members: [
          { username: "s1", role: "student" },
          { username: "ta1", role: "ta" },
        ],
        contests: [endedPublishedContest],
      }),
    );
    renderScreen();
    expect(await screen.findByRole("button", { name: "建立考試" })).toBeInTheDocument();
    expect(screen.getByText("115 上學期")).toBeInTheDocument();
    expect(screen.queryByText(/學生.*人/)).toBeNull();
    expect(screen.queryByText(/助教.*人/)).toBeNull();
    expect(screen.getByText("期中考")).toBeInTheDocument();
    expect(mocks.getClassroomMyResults).not.toHaveBeenCalled();
  });

  it.each(["overview", "contests", "schedule"])(
    "redirects ?panel=%s to exams and clears the query param",
    async (legacyPanel) => {
      mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "owner" }));
      renderScreen(`/classrooms/c1?panel=${legacyPanel}`);
      expect(await screen.findByRole("button", { name: "建立考試" })).toBeInTheDocument();
      await waitFor(() => expect(screen.getByTestId("search")).toHaveTextContent(""));
      expect(mocks.searchHistory.length).toBeLessThanOrEqual(4);
    },
  );

  it.each(["gradebook", "settings"])(
    "student opening ?panel=%s settles on exams without looping",
    async (teacherPanel) => {
      mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "member" }));
      renderScreen(`/classrooms/c1?panel=${teacherPanel}`);
      expect(await screen.findByText("尚無考試")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByTestId("search")).toHaveTextContent(""));
      expect(screen.queryByTestId("gradebook-panel")).toBeNull();
      expect(screen.queryByTestId("settings-modal")).toBeNull();
      expect(mocks.searchHistory.length).toBeLessThanOrEqual(4);
    },
  );

  it("teacher opening ?panel=gradebook stays on gradebook after classroom loads", async () => {
    mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "owner" }));
    renderScreen("/classrooms/c1?panel=gradebook");
    expect(await screen.findByTestId("gradebook-panel")).toBeInTheDocument();
    expect(screen.getByTestId("search")).toHaveTextContent("?panel=gradebook");
  });

  it.each(["?panel=settings", "?classroomSettings=1", "/settings"])("opens the dedicated settings page from %s", async (url) => {
    mocks.getClassroom.mockResolvedValue(detail());
    renderScreen("/classrooms/c1" + url);
    expect(await screen.findByRole("heading", { name: "教室設定", level: 1 })).toBeInTheDocument();
    expect(mocks.updateClassroom).not.toHaveBeenCalled();
    expect(screen.queryByTestId("student-layout")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "考試" })).toHaveAttribute("href", "/classrooms/c1");
  });

  it("offers the member import dialog on the teacher members tab", async () => {
    mocks.getClassroom.mockResolvedValue(detail());
    renderScreen("/classrooms/c1?panel=members");
    fireEvent.click(await screen.findByRole("button", { name: "addMembers" }));
    expect(await screen.findByRole("dialog", { name: "addMembersModal.title" })).toBeInTheDocument();
    const role = screen.getByRole("combobox", { name: "memberRole" });
    expect(role).toHaveValue("student");
    fireEvent.change(role, { target: { value: "teacher" } });
    expect(role).toHaveValue("teacher");
    mocks.addMembers.mockResolvedValue({ added: ["peer"], already_exists: [], not_found: [] });
    fireEvent.change(screen.getByRole("textbox", { name: "addMembersModal.usernameLabel" }), { target: { value: "peer" } });
    fireEvent.click(screen.getByRole("button", { name: "addMembersModal.confirm" }));
    await waitFor(() => expect(mocks.addMembers).toHaveBeenCalledWith("c1", ["peer"], "teacher"));
  });

  it.each(["manager", "member"] as const)("redirects %s from settings to the classroom", async (currentUserRole) => {
    mocks.getClassroom.mockResolvedValue(detail({ currentUserRole }));
    renderScreen("/classrooms/c1/settings");
    expect(await screen.findByRole("heading", { level: 1, name: "資料結構" })).toBeInTheDocument();
    expect(screen.queryByTestId("student-layout")).toBeNull();
    expect(screen.queryByRole("heading", { name: "教室設定" })).toBeNull();
    expect(screen.queryByTestId("classroom-settings-gear")).toBeNull();
  });

  it("still renders student exams panel when my-results rejects", async () => {
    mocks.getClassroom.mockResolvedValue(detail({ currentUserRole: "member", contests: [endedPublishedContest] }));
    mocks.getClassroomMyResults.mockRejectedValue(new Error("boom"));
    renderScreen();
    expect(await screen.findByText("期中考")).toBeInTheDocument();
    expect(await screen.findByText("成績已公布")).toBeInTheDocument();
    expect(screen.queryByText("未參加")).toBeNull();
  });

  it("forgets and redirects to /classrooms when the classroom is inaccessible", async () => {
    mocks.getClassroom.mockResolvedValue(undefined);
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms"));
    expect(mocks.forgetLastClassroom).toHaveBeenCalledWith(7, "c1");
    expect(mocks.lastState).toEqual({ inaccessibleClassroomId: "c1" });
  });

  it("stays on the page with a load-failed state on server errors", async () => {
    mocks.getClassroom.mockRejectedValue(Object.assign(new Error("500"), { status: 500 }));
    renderScreen();
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "error", title: "載入教室失敗" }),
      ),
    );
    expect(mocks.forgetLastClassroom).not.toHaveBeenCalled();
    expect(screen.queryByTestId("where")).toBeNull();
    expect(await screen.findByText("載入教室失敗")).toBeInTheDocument();
    expect(screen.queryByText("找不到教室")).toBeNull();
  });

  it("forgets and redirects after deleting the classroom", async () => {
    mocks.getClassroom.mockResolvedValue(detail());
    mocks.deleteClassroom.mockResolvedValue(undefined);
    renderScreen("/classrooms/c1/settings");
    fireEvent.click(await screen.findByTestId("classroom-settings-open-delete"));
    fireEvent.click(screen.getByRole("button", { name: "封存" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms"));
    expect(mocks.forgetLastClassroom).toHaveBeenCalledWith(7, "c1");
  });
});
