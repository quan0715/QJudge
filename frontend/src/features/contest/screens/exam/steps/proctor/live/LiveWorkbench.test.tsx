import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { ExamWorkspaceSlots } from "../../../ExamWorkspaceSlots";
import type { ProctorOverview } from "../proctorModel";
import { LiveWorkbench } from "./LiveWorkbench";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string, ...rest: unknown[]) => {
  const values = rest.find((arg): arg is Record<string, unknown> => typeof arg === "object" && arg !== null);
  return values?.page ? key + ":" + values.page : key;
} }), initReactI18next: { type: "3rdParty", init: () => undefined } }));
const getTargets = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/api/repositories/liveMonitoring.repository", () => ({ getLiveMonitoringTargets: getTargets }));
vi.mock("@/features/contest/hooks/useLiveMonitoringConnection", () => ({
  useLiveMonitoringConnection: () => ({ transport: { selectTargets: vi.fn(), bindTargetVideo: vi.fn() }, transportRef: { current: null }, state: "connected", reconnect: vi.fn() }),
}));
vi.mock("./FocusPanel", () => ({
  FocusPanel: ({ participant, onBack }: { participant: ContestParticipant; onBack: () => void }) => (
    <aside><h2>{participant.displayName}</h2><button type="button" onClick={onBack}>examWorkspace.proctor.live.back</button></aside>
  ),
}));

const ids = ["a", "b", "c", "d", "e"];
const participants = ids.map((id) => ({ userId: id, username: id, displayName: id.toUpperCase(), violationCount: id === "b" ? 2 : 0, examStatus: "in_progress" }) as ContestParticipant);
const contest = { id: "x", name: "期中考", startTime: "2020-01-01T00:00:00Z", endTime: "2090-01-01T00:00:00Z" } as ContestDetail;
const overview = { onlineCount: 5, total: 5, flaggedCount: 0 } as ProctorOverview;

function Location() {
  const navigate = useNavigate();
  return <><span data-testid="search">{useLocation().search}</span>
    <button type="button" onClick={() => navigate(-1)}>browser-back</button></>;
}
function show(inExamWindow = true) {
  getTargets.mockClear();
  render(<MemoryRouter initialEntries={["/start", "/proctor?mode=live"]}>
    <LiveWorkbench classroomId="c" contest={contest} participants={participants} overview={overview} inExamWindow={inExamWindow}
      isRefreshing={false} onRefresh={async () => {}} onOpenAnswers={vi.fn()} />
    <Location />
  </MemoryRouter>);
}
beforeEach(() => getTargets.mockResolvedValue({ observedAt: "t", stale: false,
  targets: ids.map((id) => ({ userId: id, identity: "id-" + id, sources: ["screen_share"] })) }));
afterEach(() => vi.clearAllMocks());

it("opens a student from the grid into the single view", async () => {
  show();
  await act(async () => {});
  fireEvent.click(screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" })[0]);
  expect(screen.getByTestId("search").textContent).toContain("focus=a");
  expect(screen.getByRole("button", { name: "examWorkspace.proctor.live.back" })).toBeVisible();
});

it("returns to the grid page the student was on", async () => {
  show();
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: "proctoringPanel.nextPage" }));
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.live.open" }));
  expect(screen.getByTestId("search").textContent).toContain("focus=e");
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.live.back" }));
  expect(screen.getByTestId("search").textContent).not.toContain("focus");
  expect(screen.getByText("proctoringPanel.pageCount:2")).toBeVisible();
});

it("stays offline before the exam, with an empty state in place of the grid", async () => {
  show(false);
  await act(async () => {});
  expect(getTargets).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "examWorkspace.proctor.live.notStarted" })).toBeVisible();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByText(/proctoringPanel.pageCount/)).toBeNull();
});

it("says so when nobody is sharing a screen yet", async () => {
  getTargets.mockResolvedValue({ observedAt: "t", stale: false, targets: [] });
  show();
  await act(async () => {});
  expect(screen.getByRole("heading", { name: "examWorkspace.proctor.live.noScreens" })).toBeVisible();
  expect(screen.queryByText(/proctoringPanel.pageCount/)).toBeNull();
});

it("keeps the grid on the page of the student the browser Back left", async () => {
  show();
  await act(async () => {});
  fireEvent.click(screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" })[0]);
  for (let step = 0; step < 4; step += 1) fireEvent.keyDown(document.body, { key: "j" });
  expect(screen.getByTestId("search").textContent).toContain("focus=e");
  fireEvent.click(screen.getByRole("button", { name: "browser-back" }));
  expect(screen.getByTestId("search").textContent).not.toContain("focus");
  expect(screen.getByText("proctoringPanel.pageCount:2")).toBeVisible();
});

it("goes back in history from the single view instead of stacking another grid entry", async () => {
  show();
  await act(async () => {});
  fireEvent.click(screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.live.back" }));
  fireEvent.click(screen.getByRole("button", { name: "browser-back" }));
  // The single view left no extra grid entry behind: one more Back reaches the page before the workbench.
  expect(screen.getByTestId("search").textContent).toBe("");
});

function SlottedLive({ inExamWindow = true, phase }: { inExamWindow?: boolean; phase?: ProctorOverview["phase"] }) {
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  return (
    <MemoryRouter initialEntries={["/proctor?mode=live"]}>
      <div data-testid="header-actions" ref={setActionHost} />
      <ExamWorkspaceSlots.Provider value={{ actionHost, registerBeforeLeave: () => () => {}, requestStep: vi.fn() }}>
        <LiveWorkbench classroomId="c" contest={contest} participants={participants} overview={{ ...overview, phase } as ProctorOverview} inExamWindow={inExamWindow}
          isRefreshing={false} onRefresh={async () => {}} onOpenAnswers={vi.fn()} />
      </ExamWorkspaceSlots.Provider>
    </MemoryRouter>
  );
}

it("portals search, summary, and refresh into the L2 header", async () => {
  render(<SlottedLive />);
  await act(async () => {});
  const host = screen.getByTestId("header-actions");
  expect(within(host).getByText("examWorkspace.proctor.liveSummary")).toBeVisible();
  expect(within(host).getByRole("searchbox")).toBeVisible();
  expect(within(host).getByRole("button", { name: "adminLayout.header.refresh" })).toBeVisible();
});

it("leaves the header empty after the exam and names it as ended", async () => {
  render(<SlottedLive inExamWindow={false} phase="ended" />);
  await act(async () => {});
  expect(within(screen.getByTestId("header-actions")).queryByRole("searchbox")).toBeNull();
  expect(screen.getByRole("heading", { name: "examWorkspace.proctor.clockEnded" })).toBeVisible();
});

it("finds a student by name from the header search", async () => {
  show();
  await act(async () => {});
  fireEvent.change(screen.getByRole("searchbox", { name: "examWorkspace.proctor.live.search" }), { target: { value: "c" } });
  const windows = screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" });
  expect(windows).toHaveLength(1);
  fireEvent.click(windows[0]);
  expect(screen.getByTestId("search").textContent).toContain("focus=c");
});

it("narrows the screens to students with incidents from the header filter", async () => {
  show();
  await act(async () => {});
  fireEvent.pointerDown(screen.getByRole("button", { name: "examWorkspace.proctor.filters.all" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("menuitem", { name: "examWorkspace.proctor.filters.flagged" }));
  const windows = screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" });
  expect(windows).toHaveLength(1);
  fireEvent.click(windows[0]);
  expect(screen.getByTestId("search").textContent).toContain("focus=b");
});

it("lays the grid out by itself, with no windows-per-page switch", async () => {
  show();
  await act(async () => {});
  expect(screen.queryByRole("group", { name: "examWorkspace.proctor.live.grid" })).toBeNull();
  expect(screen.queryByRole("button", { name: "proctoringPanel.fourView" })).toBeNull();
  expect(screen.queryByRole("button", { name: "proctoringPanel.nineView" })).toBeNull();
});
