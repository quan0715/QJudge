import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Locked, Screen, Video } from "@popcornt/ui";
import { Maximize, Timer, Unlocked, VideoOff } from "@carbon/icons-react";
import { StatusIndicator } from "@/shared/ui/kit";
import type { ContestDetail } from "@/core/entities/contest.entity";
import type { examOverview } from "../../../domain/examOverview";
import type { StudentExamStatus } from "../../../domain/studentExamStatus";

export function ExamConditions({ contest, status, overview, className }: {
  contest: ContestDetail;
  status: StudentExamStatus;
  overview: ReturnType<typeof examOverview>;
  className: string;
}) {
  const { t } = useTranslation("contest");
  const { monitored, fullscreen, waiting } = overview;
  const facts: [string, ReactNode][] = [
    [
      t("workspace.overview.conditions.monitoring", "線上監考"),
      monitored
        ? <StatusIndicator icon={Video} tone="accent">{t("workspace.overview.conditions.enabled", "已啟用")}</StatusIndicator>
        : <StatusIndicator icon={VideoOff}>{t("workspace.overview.conditions.disabled", "未啟用")}</StatusIndicator>,
    ],
    [
      t("workspace.overview.conditions.fullscreen", "全螢幕作答"),
      fullscreen
        ? <StatusIndicator icon={Maximize} tone="warning">{t("workspace.overview.conditions.required", "必須使用")}</StatusIndicator>
        : <StatusIndicator icon={Screen} tone="success">{t("workspace.overview.conditions.optional", "不強制")}</StatusIndicator>,
    ],
    [
      t("workspace.overview.conditions.rejoin", "重新進入"),
      contest.allowMultipleJoins
        ? <StatusIndicator icon={Unlocked} tone="success">{t("workspace.overview.conditions.allowed", "允許")}</StatusIndicator>
        : <StatusIndicator icon={Locked} tone="danger">{t("workspace.overview.conditions.denied", "不允許")}</StatusIndicator>,
    ],
  ];
  if (waiting && (status === "upcoming" || status === "running")) {
    facts.push([
      t("individual.timing", "計時方式"),
      <StatusIndicator icon={Timer}>{t("individual.beforeAnswer", "開始後計時，自動交卷")}</StatusIndicator>,
    ]);
  }
  if (contest.attendanceCheckEnabled && !contest.attendancePatrol) {
    const pending = contest.attendanceStatus?.checkInStatus === "event_created";
    const checkedIn = ["photo_confirmed", "teacher_assisted"].includes(
      contest.attendanceStatus?.checkInStatus ?? "",
    );
    facts.push([
      t("studentWorkspace.overview.info.checkIn", "簽到"),
      checkedIn
        ? <StatusIndicator tone="success">{t("studentWorkspace.overview.info.checkedIn", "已簽到")}</StatusIndicator>
        : <StatusIndicator tone="warning">{pending ? t("rollCall.pending") : t("studentWorkspace.overview.info.notCheckedIn", "尚未簽到")}</StatusIndicator>,
    ]);
    if (contest.examStatus === "submitted") {
      const out = contest.attendanceStatus?.checkOutStatus;
      const done = out === "teacher_assisted" || out === "photo_confirmed";
      facts.push([
        t("studentWorkspace.overview.receipt.checkOut", "簽退"),
        <StatusIndicator tone={done ? "success" : "warning"}>
          {t(done ? "rollCall.out" : out === "event_created" ? "rollCall.pending" : "rollCall.notOut")}
        </StatusIndicator>,
      ]);
    }
  }
  return (
    <dl className={className}>
      {facts.map(([term, detail]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{detail}</dd>
        </div>
      ))}
    </dl>
  );
}
