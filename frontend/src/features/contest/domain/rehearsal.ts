import type { AttendancePurpose, ContestDetail } from "@/core/entities/contest.entity";
import type { MySeat, SeatPlan } from "@/core/entities/seatPlan.entity";

/** Keep the published schedule on the information page. Only the answering clock is relative. */
export function rehearsalContest(source: ContestDetail, start: number | null, attendance: AttendancePurpose | null): ContestDetail {
  const minutes = source.individualDurationMinutes;
  const duration = minutes ? minutes * 60000 : Date.parse(source.endTime) - Date.parse(source.startTime);
  const startedAt = start === null ? undefined : new Date(start).toISOString();
  const end = start !== null && duration > 0 ? new Date(start + duration).toISOString() : source.endTime;
  return {
    ...source,
    status: "published",
    canParticipate: true,
    hasJoined: !!attendance || !!startedAt,
    hasStarted: !!startedAt,
    examStatus: startedAt ? "in_progress" : "not_started",
    startedAt,
    startTime: startedAt ?? source.startTime,
    endTime: end,
    deadlineAt: minutes && startedAt ? end : null,
    serverTimeOffsetMs: 0,
    resultsPublished: false,
    problems: source.problems.map(item => ({ ...item, userStatus: undefined })),
    attendanceStatus: source.attendanceCheckEnabled ? {
      attendanceRequired: !source.attendancePatrol,
      checkInStatus: source.attendanceProctorOnly ? "teacher_assisted" : attendance ? "photo_confirmed" : "missing",
      checkOutStatus: attendance === "check_out" ? "photo_confirmed" : "unavailable",
      canCheckIn: !attendance && !source.attendanceProctorOnly,
      canCheckOut: false,
      canStartExam: !!attendance || !!source.attendanceProctorOnly,
    } : undefined,
  };
}

export function rehearsalSeat(plan: SeatPlan): MySeat | null {
  const grid = plan.grid.map(line => line.map(cell => typeof cell === "string" ? "" as const : cell));
  const row = grid.findIndex(line => line.includes(""));
  if (row < 0) return null;
  return { row: row + 1, column: grid[row].indexOf("") + 1, grid, doors: plan.doors };
}
