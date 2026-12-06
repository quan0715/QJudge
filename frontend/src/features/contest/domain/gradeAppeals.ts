import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";

/** Any appeal not yet closed counts as an active dispute. */
export const isOpenAppeal = (appeal: GradeAppeal) => appeal.status !== "closed";

/** An open appeal currently waiting for a teacher reply. */
export const isAwaitingStaff = (appeal: GradeAppeal) =>
  appeal.status === "open" && appeal.waiting_for === "staff";

/** Appeals waiting for staff first, then other open disputes, then closed; newest activity first. */
export function sortAppeals(appeals: readonly GradeAppeal[]): GradeAppeal[] {
  return [...appeals].sort(
    (a, b) =>
      Number(isAwaitingStaff(b)) - Number(isAwaitingStaff(a)) ||
      Number(isOpenAppeal(b)) - Number(isOpenAppeal(a)) ||
      b.last_message_at.localeCompare(a.last_message_at),
  );
}
