import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";

/** Any appeal not yet closed counts as an active dispute. */
export const isOpenAppeal = (appeal: GradeAppeal) => appeal.status !== "closed";

/** An open appeal currently waiting for a teacher reply. */
export const isAwaitingStaff = (appeal: GradeAppeal) =>
  appeal.status === "open" && appeal.waiting_for === "staff";
