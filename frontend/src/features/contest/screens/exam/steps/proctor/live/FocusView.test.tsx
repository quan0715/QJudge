import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContestDetail, ContestParticipant, ParticipantDashboard } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { FocusView } from "./FocusView";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const polls = vi.hoisted(() => [] as Array<number | undefined>);
vi.mock("../../../../../hooks/useParticipantDashboard", () => ({
  useParticipantDashboard: (_contest: string, userId: string, options: { refreshIntervalMs?: number } = {}) => (polls.push(options.refreshIntervalMs), {
    data: {
      participant: { userId, username: userId, displayName: userId.toUpperCase(), examStatus: "in_progress", violationCount: 1 },
      actions: { canEditStatus: true },
      eventFeed: [
        { incidentKey: "k1", eventType: "start_exam", penalized: false, firstAt: "2026-11-01T01:00:00Z", count: 1, summary: "開始作答" },
        { incidentKey: "k2", eventType: "tab_hidden", penalized: true, firstAt: "2026-11-01T01:20:00Z", count: 2, summary: "切換分頁" },
      ],
    } as unknown as ParticipantDashboard,
    loading: false, error: "", refresh: vi.fn(),
  }),
}));
vi.mock("../../../../../hooks/useParticipantActions", () => ({
  useParticipantActions: () => ({
    busy: false, unlock: vi.fn(), reopen: vi.fn(), lock: vi.fn(), updateStatus: vi.fn(),
    confirmModalProps: { open: false, title: "", body: "", confirmLabel: "", cancelLabel: "", onConfirm: vi.fn(), onCancel: vi.fn() },
  }),
}));
vi.mock("../../../../../contexts", () => ({ useContestAdmin: () => ({ refreshParticipants: vi.fn() }) }));

const ids = ["a", "b", "c", "d", "e"];
const person = (id: string) => ({ userId: id, username: id, displayName: id.toUpperCase(), violationCount: 0, examStatus: "in_progress", connectionStatus: "live", liveMonitoringSources: ["screen_share"] }) as ContestParticipant;
const roster = ids.map(person);
const snapshot: LiveTargetSnapshot = { observedAt: null, stale: false,
  targets: ids.map((id) => ({ userId: id, identity: "id-" + id, sources: ["screen_share"] })) };
const contest = { id: "x", startTime: "2020-01-01T00:00:00Z", endTime: "2090-01-01T00:00:00Z", permissions: {} } as unknown as ContestDetail;
const handlers = { onFocus: vi.fn(), onBack: vi.fn(), onOpenAnswers: vi.fn() };
afterEach(() => vi.clearAllMocks());

function show(focusId: string, extra: ContestParticipant[] = [], inExamWindow = true) {
  const transport = { selectTargets: vi.fn(), bindTargetVideo: vi.fn() } as unknown as LiveTransport;
  render(<FocusView classroomId="c" contest={contest} roster={roster} participants={[...roster, ...extra]} snapshot={snapshot}
    transport={transport} state="connected" size={4} focusId={focusId} inExamWindow={inExamWindow} {...handlers} />);
  return transport;
}
const strip = () => within(screen.getByRole("group", { name: "examWorkspace.proctor.live.strip" }));

it("puts the student on the stage beside their panel", () => {
  const transport = show("a");
  expect(screen.getByRole("heading", { name: "A" })).toBeVisible();
  const thumbs = strip().getAllByRole("button");
  expect(thumbs[0]).toHaveAttribute("aria-pressed", "true");
  const boundScreens = (transport.bindTargetVideo as ReturnType<typeof vi.fn>).mock.calls
    .filter(([identity, source, element]) => identity === "id-a" && source === "screen_share" && element);
  expect(boundScreens).toHaveLength(1);
});

it("lists every student sharing a screen in the strip, streaming only the page around the focused one", () => {
  const transport = show("e");
  expect(strip().getAllByRole("button")).toHaveLength(5);
  expect(strip().getAllByRole("button")[4]).toHaveAttribute("aria-pressed", "true");
  const selected = (transport.selectTargets as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as Array<{ identity: string }>;
  expect(selected.map((target) => target.identity)).toEqual(["id-e"]);
});

it("scrolls the strip sideways with the mouse wheel", () => {
  show("a");
  const row = screen.getByRole("group", { name: "examWorkspace.proctor.live.strip" });
  fireEvent.wheel(row, { deltaY: 120 });
  expect(row.scrollLeft).toBe(120);
});

it("falls back to the first page for a student not sharing", () => {
  show("z", [person("z")]);
  expect(strip().getAllByRole("button")).toHaveLength(5);
  expect(screen.getByRole("img", { name: "proctoringPanel.noScreen" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Z" })).toBeVisible();
});

it("walks the screen roster with J and K and goes back with Escape", () => {
  show("b");
  fireEvent.keyDown(document.body, { key: "j" });
  expect(handlers.onFocus).toHaveBeenLastCalledWith("c");
  fireEvent.keyDown(document.body, { key: "k" });
  expect(handlers.onFocus).toHaveBeenLastCalledWith("a");
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(handlers.onBack).toHaveBeenCalledTimes(1);
});

it("stays put on an Escape that already closed something above it", () => {
  show("a");
  const escape = createEvent.keyDown(document.body, { key: "Escape" });
  escape.preventDefault();
  fireEvent(document.body, escape);
  expect(handlers.onBack).not.toHaveBeenCalled();
});

it("stays put on Escape while the lock dialog is open", () => {
  show("a");
  fireEvent.click(screen.getByRole("button", { name: /proctorActions\.lock/ }));
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(handlers.onBack).not.toHaveBeenCalled();
});

it("lists the newest events first and marks anomalies", () => {
  show("a");
  const events = within(screen.getByRole("list", { name: "examWorkspace.students.timeline" })).getAllByRole("button");
  expect(events[0].textContent).toContain("切換分頁");
  expect(events[0]).toHaveAttribute("data-penalized", "true");
  expect(events[1].textContent).toContain("開始作答");
});

it("opens the answers in the drawer", () => {
  show("a");
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.live.openAnswers" }));
  expect(handlers.onOpenAnswers).toHaveBeenCalledWith("a");
});

it("leaves keys to the answers drawer while it is open over the view", () => {
  show("b");
  const drawer = document.createElement("div");
  drawer.setAttribute("role", "dialog");
  document.body.appendChild(drawer);
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.keyDown(document.body, { key: "j" });
  drawer.remove();
  expect(handlers.onBack).not.toHaveBeenCalled();
  expect(handlers.onFocus).not.toHaveBeenCalled();
});

it("stops refreshing and offers no lock once the exam window is over", () => {
  polls.length = 0;
  show("a", [], false);
  expect(polls.at(-1)).toBeUndefined();
  expect(screen.queryByRole("button", { name: /proctorActions\.lock/ })).toBeNull();
});
