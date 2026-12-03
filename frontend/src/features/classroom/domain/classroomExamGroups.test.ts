import { describe, expect, it } from "vitest";

import type { BoundContest } from "@/core/entities/classroom.entity";
import { examRowDateMs, groupClassroomExams } from "./classroomExamGroups";

const NOW = Date.parse("2026-12-03T06:00:00Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

const contest = (id: string, overrides: Partial<BoundContest> = {}): BoundContest => ({
  contestId: id,
  contestName: id,
  contestDescription: "",
  contestStatus: "published",
  contestType: "coding",
  contestStartTime: iso(NOW - HOUR),
  contestEndTime: iso(NOW + HOUR),
  contestOwnerUsername: "t",
  participantCount: 0,
  submittedCount: null,
  boundAt: iso(NOW - 100 * HOUR),
  ...overrides,
});

const ids = (list: BoundContest[]) => list.map((c) => c.contestId);

describe("groupClassroomExams", () => {
  it("groups published contests by time", () => {
    const groups = groupClassroomExams(
      [
        contest("before", { contestStartTime: iso(NOW + HOUR), contestEndTime: iso(NOW + 2 * HOUR) }),
        contest("during"),
        contest("after", { contestStartTime: iso(NOW - 2 * HOUR), contestEndTime: iso(NOW - HOUR) }),
      ],
      NOW,
    );
    expect(ids(groups.upcoming)).toEqual(["before"]);
    expect(ids(groups.running)).toEqual(["during"]);
    expect(ids(groups.ended)).toEqual(["after"]);
    expect(groups.drafts).toEqual([]);
  });

  it("keeps drafts in drafts even when their time has passed", () => {
    const groups = groupClassroomExams(
      [contest("d", { contestStatus: "draft", contestEndTime: iso(NOW - HOUR), contestStartTime: iso(NOW - 2 * HOUR) })],
      NOW,
    );
    expect(ids(groups.drafts)).toEqual(["d"]);
    expect(groups.ended).toEqual([]);
  });

  it("sorts running by end asc, upcoming by start asc, drafts by start asc with missing start last, ended by end desc", () => {
    const groups = groupClassroomExams(
      [
        contest("r-late", { contestEndTime: iso(NOW + 3 * HOUR) }),
        contest("r-soon", { contestEndTime: iso(NOW + HOUR) }),
        contest("u-late", { contestStartTime: iso(NOW + 5 * HOUR), contestEndTime: iso(NOW + 6 * HOUR) }),
        contest("u-soon", { contestStartTime: iso(NOW + 2 * HOUR), contestEndTime: iso(NOW + 9 * HOUR) }),
        contest("d-none", { contestStatus: "draft", contestStartTime: "" }),
        contest("d-late", { contestStatus: "draft", contestStartTime: iso(NOW + 9 * HOUR) }),
        contest("d-soon", { contestStatus: "draft", contestStartTime: iso(NOW + HOUR) }),
        contest("e-old", { contestStartTime: iso(NOW - 9 * HOUR), contestEndTime: iso(NOW - 8 * HOUR) }),
        contest("e-new", { contestStartTime: iso(NOW - 3 * HOUR), contestEndTime: iso(NOW - 2 * HOUR) }),
      ],
      NOW,
    );
    expect(ids(groups.running)).toEqual(["r-soon", "r-late"]);
    expect(ids(groups.upcoming)).toEqual(["u-soon", "u-late"]);
    expect(ids(groups.drafts)).toEqual(["d-soon", "d-late", "d-none"]);
    expect(ids(groups.ended)).toEqual(["e-new", "e-old"]);
  });

  it("falls back to boundAt when start or end is missing", () => {
    const groups = groupClassroomExams(
      [contest("x", { contestStartTime: "", contestEndTime: "" })],
      NOW,
    );
    expect(ids(groups.ended)).toEqual(["x"]);
  });
});

describe("examRowDateMs", () => {
  it("returns end for running/ended and start for upcoming/drafts, null for a draft without start", () => {
    const c = contest("c", { contestStartTime: iso(NOW - HOUR), contestEndTime: iso(NOW + HOUR) });
    expect(examRowDateMs(c, "running")).toBe(NOW + HOUR);
    expect(examRowDateMs(c, "ended")).toBe(NOW + HOUR);
    expect(examRowDateMs(c, "upcoming")).toBe(NOW - HOUR);
    expect(examRowDateMs(c, "drafts")).toBe(NOW - HOUR);
    expect(examRowDateMs(contest("d", { contestStatus: "draft", contestStartTime: "" }), "drafts")).toBeNull();
  });
});
