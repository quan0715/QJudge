import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";

/** An appeal the teacher still owes a reply to. */
export const isAwaitingStaff = (appeal: GradeAppeal) => appeal.status === "open" && appeal.waiting_for === "staff";

/** Appeals waiting for staff first, then the most recently active. */
export function sortAppeals(appeals: readonly GradeAppeal[]): GradeAppeal[] {
  return [...appeals].sort((a, b) =>
    Number(isAwaitingStaff(b)) - Number(isAwaitingStaff(a)) || b.last_message_at.localeCompare(a.last_message_at));
}
