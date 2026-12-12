import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Locked, View, WarningAltFilled } from "@carbon/icons-react";
import { Button, StatusIndicator, Tooltip } from "@/shared/ui/kit";
import { useExamMonitoringStatus } from "../../contexts/ExamMonitoringStatusContext";
import { ExamModeMonitorModal } from "../modals/ExamModeMonitorModal";
import type { ContestDetail } from "@/core/entities/contest.entity";

export function ExamMonitoringIndicator({ contest }: { contest: ContestDetail }) {
  const { t } = useTranslation("contest");
  const [monitoringOpen, setMonitoringOpen] = useState(false);
  const monitoringReminder = useExamMonitoringStatus();
  if (!contest.cheatDetectionEnabled) return null;
  const monitoringLabel = monitoringReminder
    ? t(`exam.monitoringReminder.${monitoringReminder.source}`, {
        defaultValue: t("exam.monitoringIssueHint", "監控需處理"),
      })
    : contest.examStatus === "locked"
      ? t("exam.locked", "已鎖定")
      : contest.examStatus === "paused"
        ? t("exam.paused", "已暫停")
        : t("exam.monitoring", "監控中");
  const MonitoringIcon = monitoringReminder || contest.examStatus === "paused"
    ? WarningAltFilled
    : contest.examStatus === "locked"
      ? Locked
      : View;
  const tone = monitoringReminder?.tone === "critical" || contest.examStatus === "locked" ? "danger"
    : monitoringReminder || contest.examStatus === "paused" ? "warning" : "success";
  return (
    <>
      <Tooltip label={monitoringLabel} side="left">
        <Button kind="ghost" aria-label={monitoringLabel} onClick={() => setMonitoringOpen(true)}>
          <StatusIndicator tone={tone} icon={MonitoringIcon} iconOnly />
        </Button>
      </Tooltip>
      <ExamModeMonitorModal open={monitoringOpen} onRequestClose={() => setMonitoringOpen(false)} />
    </>
  );
}
