import { getBoundContestTimeRange, type BoundContest } from "@/core/entities/classroom.entity";

export interface ClassroomExamGroups {
  running: BoundContest[];
  upcoming: BoundContest[];
  drafts: BoundContest[];
  ended: BoundContest[];
}

export type ClassroomExamGroup = keyof ClassroomExamGroups;

const draftStartMs = (contest: BoundContest): number | null => {
  if (!contest.contestStartTime) return null;
  const ms = new Date(contest.contestStartTime).getTime();
  return Number.isNaN(ms) ? null : ms;
};

export function examRowDateMs(contest: BoundContest, group: ClassroomExamGroup): number | null {
  if (group === "drafts") return draftStartMs(contest);
  const { startMs, endMs } = getBoundContestTimeRange(contest);
  const ms = group === "running" || group === "ended" ? endMs : startMs;
  return Number.isNaN(ms) ? null : ms;
}

const byDate =
  (group: ClassroomExamGroup, direction: 1 | -1) => (a: BoundContest, b: BoundContest) => {
    const aMs = examRowDateMs(a, group);
    const bMs = examRowDateMs(b, group);
    if (aMs === null && bMs === null) return 0;
    if (aMs === null) return 1;
    if (bMs === null) return -1;
    return (aMs - bMs) * direction;
  };

export function groupClassroomExams(contests: BoundContest[], nowMs: number): ClassroomExamGroups {
  const groups: ClassroomExamGroups = { running: [], upcoming: [], drafts: [], ended: [] };
  for (const contest of contests) {
    if (contest.contestStatus === "draft") {
      groups.drafts.push(contest);
      continue;
    }
    const { startMs, endMs } = getBoundContestTimeRange(contest);
    if (nowMs < startMs) groups.upcoming.push(contest);
    else if (nowMs < endMs) groups.running.push(contest);
    else groups.ended.push(contest);
  }
  groups.running.sort(byDate("running", 1));
  groups.upcoming.sort(byDate("upcoming", 1));
  groups.drafts.sort(byDate("drafts", 1));
  groups.ended.sort(byDate("ended", -1));
  return groups;
}
