import { it, expect } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { buildStudentRailItems } from "./studentRail";
const contest = {contestType:"coding", examStatus:"in_progress", hasJoined:true} as ContestDetail;
it("standings only when the scoreboard is visible", () => {
  expect(buildStudentRailItems(contest,false)).toEqual(["info","settings"]);
  expect(buildStudentRailItems({...contest,scoreboardVisibleDuringContest:true},true)).toContain("standings");
});
it("never offers announcements or questions this phase", () => {
  expect(buildStudentRailItems(null,true)).toEqual(["info"]);
});
it("offers exam settings only to a coding exam, where there is a language and an editor to set", () => {
  expect(buildStudentRailItems(contest,false)).toContain("settings");
  expect(buildStudentRailItems({...contest,contestType:"paper_exam"} as ContestDetail,false)).toEqual(["info"]);
});
it("hides standings for individually timed exams even if the scoreboard flag is set", () => {
  expect(buildStudentRailItems({ ...contest, individualDurationMinutes: 45, scoreboardVisibleDuringContest: true }, false)).not.toContain("standings");
});
