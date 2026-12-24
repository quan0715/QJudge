import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import ProctorStep from "./ProctorStep";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => undefined },
}));

vi.mock("@/infrastructure/api/repositories/contest.repository", async (original) => ({
  ...await original<typeof import("@/infrastructure/api/repositories/contest.repository")>(),
  getContestStandings: adminMock.standings,
}));

const adminMock = vi.hoisted(() => ({
  standings: vi.fn(),
  participants: [] as ContestParticipant[],
  eventFeed: [] as unknown[],
  isRefreshing: false,
  refreshAdminData: vi.fn(async () => undefined),
}));

vi.mock("@/features/contest/contexts", () => ({
  useContestAdmin: () => adminMock,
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
  // The page header's action slot, as the exam workspace provides it.
  const actionHost = document.createElement("div");
  actionHost.setAttribute("data-testid", "header-actions");
  document.body.appendChild(actionHost);

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider><MemoryRouter initialEntries={[initialUrl]}>
        <ExamWorkspaceSlots.Provider
          value={{ actionHost, registerBeforeLeave, requestStep, openStudent }}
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
      </MemoryRouter></ThemeProvider>
    </QueryClientProvider>,
  );

  return { requestStep, openStudent };
}

describe("ProctorStep", () => {
  it("gates patrol and retires the coding leaderboard", () => {
    renderProctor({ ...baseContest, contestType: "coding" }, "/proctor?view=standings");
    expect(adminMock.standings).not.toHaveBeenCalled();
    expect(screen.queryByText("patrol.mode")).toBeNull();
  });

  it("shows patrol progress and opens the dedicated view", () => {
    renderProctor({ ...baseContest, attendancePatrol: true });
    const legend = within(screen.getByRole("list", { name: "patrol.mode" }));
    expect(legend.getByText("patrol.waiting").closest("li")).toHaveTextContent(/3$/);
    expect(screen.getByRole("img", { name: "patrol.mode" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "patrol.mode" }));
    expect(screen.getByRole("button", { name: "patrol.exit" })).toBeVisible();
  });

  it("rejects a patrol link when disabled", () => {
    renderProctor(baseContest, "/proctor?view=patrol");
    expect(screen.queryByText("patrol.exit")).toBeNull();
    expect(screen.getByText("王小明")).toBeVisible();
  });

  it("sorts scores high to low and passes the same order to the drawer", () => {
    const { openStudent } = renderProctor();
    fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.columns.score" }));
    fireEvent.click(screen.getByText("陳小美"));
    expect(openStudent).toHaveBeenCalledWith("3", ["3", "1", "2"]);
  });

  it("keeps a paper exam on its roster for a standings link", () => {
    renderProctor(baseContest, "/proctor?view=standings");
    expect(adminMock.standings).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "workspace.standings.title" })).toBeNull();
  });

  beforeEach(() => {
    adminMock.participants = sampleParticipants;
    adminMock.eventFeed = [];
    adminMock.isRefreshing = false;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("offers live proctoring as the one primary header action while the exam runs", () => {
    renderProctor();

    expect(screen.queryByRole("region", { name: "examWorkspace.proctor.heroLabel" })).toBeNull();
    const actions = within(screen.getAllByTestId("header-actions").at(-1)!);
    expect(actions.getAllByRole("button").filter((button) => button.dataset.kind === "primary")).toHaveLength(1);
    const live = actions.getByRole("button", { name: "examWorkspace.proctor.enterLiveStage" });
    expect(live).toHaveAttribute("data-kind", "primary");

    fireEvent.click(live);
    expect(screen.getByTestId("location-search").textContent).toContain("mode=live");
    expect(screen.getByTestId("live-stage")).toBeVisible();
  });

  it("switches roster categories from status tabs, with no view switch above them", () => {
    renderProctor();

    expect(screen.queryByRole("button", { name: "examWorkspace.proctor.views.roster" })).toBeNull();
    expect(screen.queryByRole("button", { name: /examWorkspace\.proctor\.views\.events/ })).toBeNull();
    const tabs = within(screen.getByRole("group", { name: "examWorkspace.proctor.rosterFilter" }));
    expect(tabs.getByRole("button", { name: /filters\.all.*3/ })).toHaveAttribute("aria-pressed", "true");
    const inProgress = tabs.getByRole("button", { name: /filters\.in_progress.*2/ });
    expect(inProgress.querySelector('[data-status-tone="accent"] svg')).not.toBeNull();
    expect(tabs.getByRole("button", { name: /filters\.submitted/ }).querySelector('[data-status-tone="success"] svg')).not.toBeNull();
    expect(tabs.getByRole("button", { name: /filters\.flagged.*1/ }).querySelector('[data-status-tone="warning"] svg')).not.toBeNull();
    expect(tabs.queryByRole("button", { name: /filters\.locked/ })).toBeNull();

    fireEvent.click(tabs.getByRole("button", { name: /filters\.submitted/ }));
    expect(tabs.getByRole("button", { name: /filters\.submitted/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /陳小美/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /李大華/ })).toBeNull();
  });

  it("names each part of the hand-in donut in a legend with its count", () => {
    renderProctor();

    const legend = within(screen.getByRole("list", { name: "examWorkspace.proctor.progressTitle" }));
    expect(legend.getByText("examWorkspace.proctor.filters.not_started").closest("li")).toHaveTextContent(/0$/);
    expect(legend.getByText("examWorkspace.proctor.filters.in_progress").closest("li")).toHaveTextContent(/2$/);
    expect(legend.getByText("examWorkspace.proctor.filters.submitted").closest("li")).toHaveTextContent(/1$/);
  });

  it("shows the exam events on their own page", () => {
    renderProctor(baseContest, "/proctor?view=events");

    expect(screen.getByTestId("logs-panel")).toHaveAttribute("data-show-student", "true");
    expect(screen.queryByRole("group", { name: "examWorkspace.proctor.rosterFilter" })).toBeNull();
    expect(screen.queryByRole("img", { name: "examWorkspace.proctor.progressTitle" })).toBeNull();
  });

  it("opens the student directly without a live session for an in-person exam", () => {
    const { openStudent } = renderProctor({ ...baseContest, cheatDetectionEnabled: false });
    fireEvent.click(screen.getByRole("button", { name: /王小明/ }));
    expect(openStudent).toHaveBeenCalledWith("1", expect.any(Array));
    expect(screen.queryByTestId("live-stage")).toBeNull();
    expect(screen.queryByRole("button", { name: "examWorkspace.proctor.enterLiveStage" })).toBeNull();
  });

  it("opens a student still in the exam on the live dashboard, focused on them", () => {
    const { openStudent } = renderProctor();

    fireEvent.click(screen.getByRole("button", { name: /王小明/ }));
    const search = screen.getByTestId("location-search").textContent ?? "";
    expect(search).toContain("mode=live");
    expect(search).toContain("focus=1");
    expect(openStudent).not.toHaveBeenCalled();
  });

  it("shows the hand-in donut beside the exam clock, without an event chart", () => {
    adminMock.eventFeed = [
      { incidentKey: "a", eventType: "blur", priority: 0, category: "focus", penalized: true, firstAt: "2026-11-01T00:10:00Z", lastAt: "2026-11-01T00:10:00Z", count: 1, hasEvidence: false, summary: "", source: "exam_event" },
    ];
    renderProctor();

    expect(screen.getByRole("img", { name: "examWorkspace.proctor.progressTitle" })).toBeVisible();
    expect(screen.getByText("examWorkspace.proctor.clockRemaining")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "examWorkspace.sidebar.examProgress" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /eventsTitle/ })).toBeNull();
  });

  it("keeps the header to finding students once the exam has ended, with no next-phase button", () => {
    renderProctor({ ...baseContest, endTime: "2020-01-02T00:00:00Z" });

    const actions = within(screen.getAllByTestId("header-actions").at(-1)!);
    expect(actions.getByRole("searchbox")).toBeVisible();
    expect(actions.getByRole("button", { name: "adminLayout.header.refresh" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "examWorkspace.proctor.goToGrade" })).toBeNull();
    expect(screen.queryByRole("button", { name: "examWorkspace.proctor.goToResults" })).toBeNull();
  });

  it("finds a student from the header search", () => {
    renderProctor();

    const actions = within(screen.getAllByTestId("header-actions").at(-1)!);
    fireEvent.change(actions.getByRole("searchbox"), { target: { value: "陳" } });
    expect(screen.getByRole("button", { name: /陳小美/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /李大華/ })).toBeNull();
  });

  it("opens a student who handed in in the drawer, in roster order", () => {
    const { openStudent } = renderProctor();

    fireEvent.click(screen.getByRole("button", { name: /陳小美/ }));
    expect(openStudent).toHaveBeenCalledWith("3", ["2", "1", "3"]);
  });

  it("hides questions and announcements, sending legacy links to the roster", () => {
    renderProctor(baseContest, "/proctor?tab=clarifications");
    expect(screen.queryByTestId("clarifications-panel")).toBeNull();
    expect(screen.queryByRole("button", { name: "examWorkspace.proctor.views.announcements" })).toBeNull();
    expect(screen.getByRole("button", { name: /李大華/ })).toBeVisible();
  });

  it("opens a student's answers in the drawer from the live workbench", () => {
    const { openStudent } = renderProctor(baseContest, "/proctor?mode=live");
    const stage = screen.getByTestId("live-stage");

    fireEvent.click(within(stage).getByRole("button", { name: "王小明" }));
    expect(openStudent).toHaveBeenCalledWith("1", ["7", "1"]);
  });
});
