import type { ContestDetail } from "@/core/entities/contest.entity";
import { isContestParticipant } from "../../domain/contestRuntimePolicy";
import { resolveStudentContestPhase, type StudentContestPhase } from "../studentDashboard/studentDashboardState";

export type StudentRailId = "submissions" | "standings" | "announcements" | "questions" | "info" | "settings";

/** A coding exam's scoreboard: open during the exam if the teacher allows it, afterwards with full access. */
export function canSeeStandings(
  contest: ContestDetail | null,
  { preview, participant, phase }: { preview: boolean; participant: boolean; phase: StudentContestPhase },
) {
  if (contest?.contestType !== "coding" || contest.individualDurationMinutes) return false;
  if (contest.scoreboardVisibleDuringContest) return true;
  return !preview && participant && phase === "after" && Boolean(contest.permissions?.canViewFullScoreboard);
}

export function buildStudentRailItems(contest: ContestDetail | null, preview: boolean): StudentRailId[] {
  const standings =
    contest &&
    canSeeStandings(contest, {
      preview,
      participant: isContestParticipant(contest),
      phase: resolveStudentContestPhase(contest),
    });
  const ids: StudentRailId[] = standings ? ["standings", "info"] : ["info"];
  // A coding exam has a language and an editor to set; a paper exam has neither.
  if (contest?.contestType === "coding") ids.push("settings");
  return ids;
}
