import { describe, expect, it } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import {
  buildProctorOverview,
  filterProctorRoster,
  isProctorLiveMode,
  resolveProctorPhase,
  resolveProctorView,
} from "./proctorModel";

const person = (
  userId: string,
  overrides: Partial<ContestParticipant> = {},
): ContestParticipant => ({
  userId,
  username: "u" + userId,
  displayName: "學生 " + userId,
  score: 0,
  joinedAt: "2026-11-01T00:00:00Z",
  examStatus: "not_started",
  violationCount: 0,
  ...overrides,
});

describe("isProctorLiveMode", () => {
  it("recognizes mode=live and legacy monitor=1", () => {
    expect(isProctorLiveMode(new URLSearchParams("mode=live"))).toBe(true);
    expect(isProctorLiveMode(new URLSearchParams("monitor=1"))).toBe(true);
    expect(isProctorLiveMode(new URLSearchParams(""))).toBe(false);
    expect(isProctorLiveMode(new URLSearchParams("view=events"))).toBe(false);
  });
});

describe("resolveProctorView", () => {
  it("resolves view params and legacy tab=clarifications", () => {
    expect(resolveProctorView(new URLSearchParams(""))).toBe("roster");
    expect(resolveProctorView(new URLSearchParams("view=events"))).toBe("events");
    expect(resolveProctorView(new URLSearchParams("view=announcements"))).toBe("roster");
    expect(resolveProctorView(new URLSearchParams("tab=clarifications"))).toBe("roster");
    expect(resolveProctorView(new URLSearchParams("view=unknown"))).toBe("roster");
  });
});

describe("resolveProctorPhase", () => {
  const contest = {
    startTime: "2026-11-01T10:00:00Z",
    endTime: "2026-11-01T12:00:00Z",
  };

  it("classifies upcoming, running, and ended timestamps", () => {
    expect(resolveProctorPhase(contest, Date.parse("2026-11-01T09:59:59Z"))).toBe("upcoming");
    expect(resolveProctorPhase(contest, Date.parse("2026-11-01T10:00:00Z"))).toBe("running");
    expect(resolveProctorPhase(contest, Date.parse("2026-11-01T11:30:00Z"))).toBe("running");
    expect(resolveProctorPhase(contest, Date.parse("2026-11-01T12:00:00Z"))).toBe("ended");
  });
});

describe("buildProctorOverview", () => {
  it("tallies exam statuses, online presence, flagged users, and violations", () => {
    const contest = {
      startTime: "2026-11-01T10:00:00Z",
      endTime: "2026-11-01T12:00:00Z",
    };
    const participants: ContestParticipant[] = [
      person("1", { examStatus: "in_progress", connectionStatus: "live", liveMonitoringOnline: true }),
      person("2", { examStatus: "paused", connectionStatus: "online", violationCount: 2 }),
      person("3", { examStatus: "submitted", violationCount: 1 }),
      person("4", { examStatus: "locked", lockReason: "切換分頁過多" }),
      person("5", { examStatus: "not_started" }),
    ];

    const overview = buildProctorOverview(
      contest,
      participants,
      Date.parse("2026-11-01T11:00:00Z"),
    );

    expect(overview).toEqual({
      phase: "running",
      total: 5,
      inProgress: 2,
      submitted: 1,
      locked: 1,
      notStarted: 1,
      enteredCount: 4,
      onlineCount: 2,
      flaggedCount: 3,
      totalViolations: 3,
    });
  });
});

describe("filterProctorRoster", () => {
  it("distinguishes arrival, pending photos and departure", () => {
    const roster = [
      person("1", { checkInState: "missing" }), person("2", { checkInState: "pending" }),
      person("3", { checkInState: "confirmed", checkOutState: "confirmed" }),
    ];
    expect(filterProctorRoster(roster, "missing", "")).toEqual([roster[0]]);
    expect(filterProctorRoster(roster, "pending", "")).toEqual([roster[1]]);
    expect(filterProctorRoster(roster, "checkedOut", "")).toEqual([roster[2]]);
  });

  const participants: ContestParticipant[] = [
    person("1", { displayName: "王小明", username: "ming", examStatus: "in_progress", connectionStatus: "live" }),
    person("2", { displayName: "李大華", username: "hua", examStatus: "locked", violationCount: 3 }),
    person("3", { displayName: "陳小美", username: "mei", examStatus: "submitted", violationCount: 1 }),
    person("4", { displayName: "張無忌", username: "wuji", examStatus: "not_started" }),
  ];

  it("filters by status bucket and search query", () => {
    expect(filterProctorRoster(participants, "all", "").map((p) => p.userId)).toEqual([
      "2",
      "3",
      "1",
      "4",
    ]);
    expect(filterProctorRoster(participants, "flagged", "").map((p) => p.userId)).toEqual([
      "2",
      "3",
    ]);
    expect(filterProctorRoster(participants, "locked", "").map((p) => p.userId)).toEqual(["2"]);
    // A locked student is still in the room, so answering lists them, as the hand-in donut counts them.
    expect(filterProctorRoster(participants, "in_progress", "").map((p) => p.userId)).toEqual(["2", "1"]);
    expect(filterProctorRoster(participants, "all", "mei").map((p) => p.userId)).toEqual(["3"]);
    expect(filterProctorRoster(participants, "all", "王小明").map((p) => p.userId)).toEqual(["1"]);
  });
});
