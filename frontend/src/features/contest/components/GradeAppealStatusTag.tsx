import { useTranslation } from "react-i18next";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { StatusIndicator } from "@/shared/ui/kit";
import { APPEAL_STATUS, appealState, type AppealState } from "@/features/contest/constants/statusTones";

const LABEL: Record<AppealState, [key: string, fallback: string]> = {
  closed: ["gradeAppeal.statusClosed", "已結案"],
  awaitingStudent: ["gradeAppeal.waitingForStudent", "等待考生回覆"],
  awaitingStaff: ["gradeAppeal.waitingForStaff", "等待教師回覆"],
  open: ["gradeAppeal.statusOpen", "未結案"],
};

/** Where a grade appeal stands, on the shared status palette. */
export default function GradeAppealStatusTag({ appeal }: { appeal: GradeAppeal }) {
  const { t } = useTranslation("contest");
  const state = appealState(appeal);
  const [key, fallback] = LABEL[state];
  return <StatusIndicator {...APPEAL_STATUS[state]}>{t(key, fallback)}</StatusIndicator>;
}
