import { describe, expect, it } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import { gridLayout, pageCount, pageOf, pageRows, resolveFocus, screenRoster, withFocus } from "./liveWorkbenchModel";

const person = (userId: string, displayName: string) => ({ userId, username: "u" + userId, displayName }) as ContestParticipant;
const snapshot = (targets: Array<[string, string[]]>): LiveTargetSnapshot => ({
  observedAt: null, stale: false,
  targets: targets.map(([userId, sources]) => ({ userId, identity: "id-" + userId, sources: sources as never })),
});

describe("screenRoster", () => {
  it("keeps students who share a screen, by name then id", () => {
    const rows = screenRoster(
      [person("3", "Bob"), person("2", "Ann"), person("1", "Ann"), person("4", "Cat")],
      snapshot([["1", ["screen_share"]], ["2", ["screen_share", "webcam"]], ["3", ["screen_share"]], ["4", ["webcam"]]]),
    );
    expect(rows.map((row) => row.userId)).toEqual(["1", "2", "3"]);
  });
});

describe("paging", () => {
  const ids = ["a", "b", "c", "d", "e"];
  it("counts at least one page", () => {
    expect(pageCount(0, 4)).toBe(1);
    expect(pageCount(5, 4)).toBe(2);
  });
  it("finds the page that holds a student, or the first", () => {
    expect(pageOf(ids, "e", 4)).toBe(1);
    expect(pageOf(ids, "zz", 4)).toBe(0);
    expect(pageOf(ids, null, 4)).toBe(0);
  });
  it("clamps a page past the end to the last page", () => {
    expect(pageRows([1, 2, 3, 4, 5], 9, 4)).toEqual([5]);
  });
});

describe("focus in the address", () => {
  it("reads and writes the focused student", () => {
    expect(resolveFocus(new URLSearchParams("mode=live&focus=7"))).toBe("7");
    expect(resolveFocus(new URLSearchParams("mode=live"))).toBeNull();
    expect(withFocus(new URLSearchParams("mode=live"), "7").toString()).toBe("mode=live&focus=7");
    expect(withFocus(new URLSearchParams("mode=live&focus=7"), null).toString()).toBe("mode=live");
  });
});

describe("gridLayout", () => {
  it("fits a few students on one page, as large as the area allows", () => {
    expect(gridLayout(4, 1200, 800)).toEqual({ columns: 2, rows: 2, perPage: 4 });
    expect(gridLayout(1, 1200, 800)).toEqual({ columns: 1, rows: 1, perPage: 1 });
  });

  it("pages a full room at the smallest readable window size", () => {
    expect(gridLayout(32, 1200, 800)).toEqual({ columns: 3, rows: 3, perPage: 9 });
  });

  it("uses more columns on a wider area", () => {
    expect(gridLayout(32, 1800, 800).columns).toBeGreaterThan(3);
  });

  it("falls back to four windows before the area is measured", () => {
    expect(gridLayout(10, 0, 0)).toEqual({ columns: 2, rows: 2, perPage: 4 });
  });
});
