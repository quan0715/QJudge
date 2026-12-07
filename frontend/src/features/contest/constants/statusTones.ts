import { Locked, PauseFilled } from "@carbon/icons-react";
import type { ContestStatus, ExamStatusType } from "@/core/entities/contest.entity";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import type { StatusSpec } from "@/shared/ui/kit";

/*
 * Every contest state on the shared status palette (kit StatusIndicator, tokens.scss status block).
 * A screen that shows one of these states takes its tone from here; a new kind of state gets its map here.
 */

/** A student's attempt. */
export const EXAM_STATUS: Record<ExamStatusType, StatusSpec> = {
  not_started: { tone: "neutral" },
  in_progress: { tone: "accent" },
  paused: { tone: "warning", icon: PauseFilled },
  locked: { tone: "danger", icon: Locked },
  submitted: { tone: "success" },
};

/** The exam itself. */
export const CONTEST_STATUS: Record<ContestStatus, StatusSpec> = {
  draft: { tone: "neutral" },
  published: { tone: "success" },
};

/** A student's live connection. */
export const CONNECTION_STATUS: Record<"live" | "online" | "offline", StatusSpec> = {
  live: { tone: "accent" },
  online: { tone: "success" },
  offline: { tone: "neutral" },
};

/** A readiness check before publishing. */
export const CHECK_STATUS: Record<"done" | "warning" | "blocking", StatusSpec> = {
  done: { tone: "success" },
  warning: { tone: "warning" },
  blocking: { tone: "danger" },
};

/** Flagged for review by the proctor. */
export const FLAGGED_STATUS: StatusSpec = { tone: "warning" };

export type AppealState = "awaitingStaff" | "awaitingStudent" | "open" | "closed";

/** Where a grade appeal stands; only one waiting on the teacher asks for action. */
export const APPEAL_STATUS: Record<AppealState, StatusSpec> = {
  awaitingStaff: { tone: "warning" },
  awaitingStudent: { tone: "neutral" },
  open: { tone: "neutral" },
  closed: { tone: "success" },
};

export function appealState(appeal: Pick<GradeAppeal, "status" | "waiting_for">): AppealState {
  if (appeal.status === "closed") return "closed";
  if (appeal.waiting_for === "staff") return "awaitingStaff";
  if (appeal.waiting_for === "student") return "awaitingStudent";
  return "open";
}
