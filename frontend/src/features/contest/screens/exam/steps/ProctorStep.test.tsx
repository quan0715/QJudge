import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import ProctorStep from "./ProctorStep";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const adminMock = vi.hoisted(() => ({
  participants: [] as ContestParticipant[],
  eventFeed: [] as unknown[],
  isRefreshing: false,
  refreshAdminData: vi.fn(async () => undefined),
}));

vi.mock("@/features/contest/contexts", () => ({
  useContestAdmin: () => adminMock,
  useAdminPanelRefresh: () => ({ registerPanelRefresh: () => () => undefined }),
}));

vi.mock("@/features/contest/components/ContestClarifications", () => ({
  default: ({ announcementOpen }: { announcementOpen?: boolean }) => (
    <div data-testid="clarifications-panel" data-announcement-open={String(Boolean(announcementOpen))} />
  ),
}));

vi.mock("../events/EventTimeline", () => ({
  EventTimeline: ({ showStudent }: { showStudent?: boolean }) => <div data-testid="logs-panel" data-show-student={String(Boolean(showStudent))} />,
}));

vi.mock("./proctor/live/LiveWorkbench", () => ({
  LiveWorkbench: ({
    participants,
    onOpenAnswers,
  }: {
    participants: ContestParticipant[];
    onOpenAnswers: (id: string, order: readonly string[]) => void;
  }) => (
    <div data-testid="live-stage">
      {participants.map((p) => (
        <button key={p.userId} type="button" onClick={() => onOpenAnswers(String(p.userId), ["7", "1"])}>
          {p.displayName || p.username}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/features/contest/components/participants/ParticipantQrScanButton", () => ({
  default: () => <button type="button">scan-qr</button>,
}));

const baseContest: ContestDetail = {
  id: "contest-1",
  name: "期中考",
  description: "",
  contestType: "paper_exam",
  status: "published",
  startTime: "2020-01-01T00:00:00Z",
  endTime: "2090-01-01T00:00:00Z",
  resultsPublished: false,
  cheatDetectionEnabled: true,
  attendanceCheckEnabled: false,
  problems: [],
  permissions: {
    canEditContest: true,
    canManageClarifications: true,
  },
} as unknown as ContestDetail;

const sampleParticipants: ContestParticipant[] = [
  {
    userId: "1",
    username: "ming",
    displayName: "王小明",
    score: 85,
    joinedAt: "2026-11-01T00:00:00Z",
    examStatus: "in_progress",
    connectionStatus: "live",
    liveMonitoringOnline: true,
    violationCount: 0,
  },
  {
    userId: "2",
    username: "hua",
    displayName: "李大華",
    score: 40,
    joinedAt: "2026-11-01T00:00:00Z",
    examStatus: "locked",
    connectionStatus: "offline",
    violationCount: 3,
  },
  {
    userId: "3",
    username: "mei",
    displayName: "陳小美",
    score: 95,
    joinedAt: "2026-11-01T00:00:00Z",
    examStatus: "submitted",
    connectionStatus: "offline",
    violationCount: 0,
  },
];

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location-search">{location.search}</output>;
}

function renderProctor(contest: ContestDetail = baseContest, initialUrl = "/proctor") {
  const requestStep = vi.fn();
  const openStudent = vi.fn();
  const registerBeforeLeave = vi.fn(() => () => undefined);

  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <ExamWorkspaceSlots.Provider
        value={{ actionHost: null, registerBeforeLeave, requestStep, openStudent }}
      >
        <Routes>
          <Route
            path="*"
            element={
              <>
                <ProctorStep contestId={contest.id} contest={contest} />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </ExamWorkspaceSlots.Provider>
    </MemoryRouter>,
  );

  return { requestStep, openStudent };
}

describe("ProctorStep", () => {
  beforeEach(() => {
    adminMock.participants = sampleParticipants;
    adminMock.eventFeed = [];
    adminMock.isRefreshing = false;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders running proctor dashboard with green hero and drills into ?mode=live", () => {
    renderProctor();

    const hero = screen.getByRole("region", { name: "examWorkspace.proctor.heroLabel" });
    expect(hero).toHaveAttribute("data-entry", "proctor");
    expect(within(hero).getByText("examWorkspace.proctor.statusRunning")).toBeVisible();

    fireEvent.click(within(hero).getByRole("button", { name: "examWorkspace.proctor.enterLiveStage" }));
    expect(screen.getByTestId("location-search").textContent).toContain("mode=live");
    expect(screen.getByTestId("live-stage")).toBeVisible();
  });

  it("navigates to grade for ended paper exams and results for ended coding exams", () => {
    const endedPaper = { ...baseContest, endTime: "2020-01-02T00:00:00Z" };
    const { requestStep } = renderProctor(endedPaper);

    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.goToGrade" }));
    expect(requestStep).toHaveBeenCalledWith("grade");
  });

  it("routes ended coding exams to results step", () => {
    const endedCoding = {
      ...baseContest,
      contestType: "coding",
      endTime: "2020-01-02T00:00:00Z",
    } as ContestDetail;
    const { requestStep } = renderProctor(endedCoding);

    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.goToResults" }));
    expect(requestStep).toHaveBeenCalledWith("results");
  });

  it("opens StudentDrawer with filtered order when clicking a student row", () => {
    const { openStudent } = renderProctor();

    fireEvent.click(screen.getByRole("button", { name: /李大華/ }));
    expect(openStudent).toHaveBeenCalledWith("2", ["2", "1", "3"]);
  });

  it("switches to events and announcements tabs and supports legacy ?tab=clarifications", () => {
    renderProctor(baseContest, "/proctor?tab=clarifications");
    expect(screen.getByTestId("clarifications-panel")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.views.events" }));
    expect(screen.getByTestId("logs-panel")).toHaveAttribute("data-show-student", "true");
  });

  it("opens a student's answers in the drawer from the live workbench", () => {
    const { openStudent } = renderProctor(baseContest, "/proctor?mode=live");
    const stage = screen.getByTestId("live-stage");

    fireEvent.click(within(stage).getByRole("button", { name: "王小明" }));
    expect(openStudent).toHaveBeenCalledWith("1", ["7", "1"]);
  });
});
