import { Hourglass, Login, Time } from "@carbon/icons-react";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import type { StatusSpec } from "@/shared/ui/kit";

export const roomTones = {
  ...EXAM_STATUS,
  missing: EXAM_STATUS.not_started,
  not_started: { ...EXAM_STATUS.not_started, icon: Time },
  pending: { tone: "warning", icon: Hourglass },
  confirmed: { tone: "accent", icon: Login },
} satisfies Record<string, StatusSpec>;

export function roomState(student: ContestParticipant): keyof typeof roomTones {
  if (student.examStatus !== "not_started") return student.examStatus;
  const arrival = student.checkInState;
  return arrival && arrival !== "not_required" ? arrival : "not_started";
}
