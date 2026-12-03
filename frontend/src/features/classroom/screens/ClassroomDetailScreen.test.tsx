import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGACY_PRESET_COVER_URLS } from "@/shared/ui/image/presetCoverImages";
import ClassroomDetailScreen from "./ClassroomDetailScreen";

const mocks = vi.hoisted(() => ({
  getClassroom: vi.fn(),
  deleteClassroom: vi.fn(),
  rememberLastClassroom: vi.fn(),
  forgetLastClassroom: vi.fn(),
  showToast: vi.fn(),
  heroProps: null as Record<string, unknown> | null,
  onDelete: null as null | (() => void),
  lastState: undefined as unknown,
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
  deleteClassroom: mocks.deleteClassroom,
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
vi.mock("@/shared/layout/QJudgeHeroWidget", () => ({
  QJudgeHeroWidget: (props: { title: React.ReactNode; mark?: React.ReactNode; coverUrl?: string }) => {
    mocks.heroProps = props as unknown as Record<string, unknown>;
    return <div data-testid="hero">{props.mark}</div>;
  },
}));
vi.mock("@/features/classroom/components/ClassroomAdminLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("./panels/OverviewPanel", () => ({ OverviewPanel: () => null }));
vi.mock("./panels/SchedulePanel", () => ({ SchedulePanel: () => null }));
vi.mock("./panels/ContestPanel", () => ({ ContestPanel: () => null }));
vi.mock("./panels/MembersPanel", () => ({ MembersPanel: () => null }));
vi.mock("./panels/GradebookPanel", () => ({ GradebookPanel: () => null }));
vi.mock("../components/AnnouncementModal", () => ({ AnnouncementModal: () => null }));
vi.mock("../components/AnnouncementViewModal", () => ({ AnnouncementViewModal: () => null }));
vi.mock("@/features/classroom/components/CreateContestModal", () => ({ default: () => null }));
vi.mock("../components/ClassroomSettingsModal", () => ({
  ClassroomSettingsModal: ({ onDeleteClassroom }: { onDeleteClassroom: () => void }) => {
    mocks.onDelete = onDeleteClassroom;
    return null;
  },
}));

const detail = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  name: "資料結構",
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

const Where = () => {
  const loc = useLocation();
  mocks.lastState = loc.state;
  return <div data-testid="where">{loc.pathname}</div>;
};

const renderScreen = () =>
  render(
    <MemoryRouter initialEntries={["/classrooms/c1"]}>
      <Routes>
        <Route path="/classrooms/:classroomId" element={<ClassroomDetailScreen />} />
        <Route path="/classrooms" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("ClassroomDetailScreen", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((m) => typeof m === "function" && "mockReset" in m && (m as ReturnType<typeof vi.fn>).mockReset());
    mocks.heroProps = null;
    mocks.lastState = undefined;
    mocks.onDelete = null;
  });

  it("remembers the classroom after a successful load and renders the identity mark", async () => {
    mocks.getClassroom.mockResolvedValue(detail());
    renderScreen();
    expect(await screen.findByRole("img", { name: "資料結構" })).toBeInTheDocument();
    expect(mocks.rememberLastClassroom).toHaveBeenCalledWith(7, "c1");
    expect(mocks.heroProps?.coverUrl).toBeUndefined();
  });

  it("passes a custom cover through but drops legacy preset covers", async () => {
    mocks.getClassroom.mockResolvedValue(detail({ coverUrl: "https://example.com/c.png" }));
    renderScreen();
    await screen.findByTestId("hero");
    expect(mocks.heroProps?.coverUrl).toBe("https://example.com/c.png");
  });

  it("renders no hero background for a legacy preset cover", async () => {
    mocks.getClassroom.mockResolvedValue(detail({ coverUrl: LEGACY_PRESET_COVER_URLS[0] }));
    renderScreen();
    await screen.findByTestId("hero");
    expect(mocks.heroProps?.coverUrl).toBeUndefined();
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
    renderScreen();
    await screen.findByTestId("hero");
    await waitFor(() => expect(mocks.onDelete).not.toBeNull());
    mocks.onDelete?.();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms"));
    expect(mocks.forgetLastClassroom).toHaveBeenCalledWith(7, "c1");
  });
});
