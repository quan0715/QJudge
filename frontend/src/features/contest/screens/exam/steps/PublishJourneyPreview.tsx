import { CheckmarkFilled, ErrorFilled, WarningAlt } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ContestType } from "@/core/entities/contest.entity";
import {
  buildStudentJourneySteps,
  computeExamDurationMinutes,
  formatExamDuration,
  type ExamPresetMatch,
  type ExamPublishToggleConfig,
} from "@/features/contest/domain/examPublishConfig";
import { Tag } from "@/shared/ui/kit";
import styles from "./PublishJourneyPreview.module.scss";

export interface PublishJourneyPreviewProps {
  name: string;
  contestType: ContestType;
  status: "draft" | "published";
  startTime: string;
  endTime: string;
  questionCount: number;
  canPublish: boolean;
  presetId: ExamPresetMatch;
  config: ExamPublishToggleConfig;
  onGoCompose?: () => void;
}

export function PublishJourneyPreview({
  name,
  contestType,
  status,
  startTime,
  endTime,
  questionCount,
  canPublish,
  presetId,
  config,
  onGoCompose,
}: PublishJourneyPreviewProps) {
  const { t, i18n } = useTranslation("contest");
  const language = i18n.language || "zh-TW";

  const durationMinutes = computeExamDurationMinutes(startTime, endTime);
  const validSchedule = canPublish && durationMinutes !== null && durationMinutes > 0;
  const journeySteps = buildStudentJourneySteps({
    ...config,
    startTime,
    endTime,
  });

  const endMs = Date.parse(endTime);
  const startMs = Date.parse(startTime);
  const cardStamp = Number.isFinite(endMs) ? endMs : Number.isFinite(startMs) ? startMs : null;
  const monthLabel =
    cardStamp !== null
      ? new Intl.DateTimeFormat(language, { month: "short" }).format(cardStamp)
      : "";
  const dayLabel = cardStamp !== null ? String(new Date(cardStamp).getDate()) : "—";
  const endTimeLabel = Number.isFinite(endMs)
    ? `${new Intl.DateTimeFormat(language, { month: "numeric", day: "numeric" }).format(endMs)} ${new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(endMs)}`
    : t("examWorkspace.publish.previewCardNoSchedule", "尚未排定時間");

  const presetLabels: Record<ExamPresetMatch, string> = {
    practice: t("examWorkspace.publish.presets.practice.title", "課堂練習／作業"),
    in_class: t("examWorkspace.publish.presets.in_class.title", "教室實體小考"),
    proctored: t("examWorkspace.publish.presets.proctored.title", "線上正式考"),
    custom: t("examWorkspace.publish.presets.custom", "自訂設定"),
  };

  return (
    <aside className={styles.rail} aria-label={t("examWorkspace.publish.previewRailLabel", "發布預覽")}>
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 className={styles.sectionTitle}>
            {t("examWorkspace.publish.readinessTitle", "發布前確認")}
          </h3>
          <Tag tone={status === "published" ? "success" : "neutral"}>
            {t(
              status === "published"
                ? "examWorkspace.publish.published"
                : "examWorkspace.publish.draft",
            )}
          </Tag>
        </div>

        <ul className={styles.checklist}>
          <li className={styles.checkItem}>
            <span className={styles.checkIcon} data-tone={validSchedule ? "done" : "blocking"}>
              {validSchedule ? (
                <CheckmarkFilled size={15} aria-hidden="true" />
              ) : (
                <ErrorFilled size={15} aria-hidden="true" />
              )}
            </span>
            <div className={styles.checkBody}>
              <span className={styles.checkLabel}>
                {t("examWorkspace.publish.readiness.schedule", "考試時段")}
              </span>
              <span className={styles.checkDetail}>
                {validSchedule && durationMinutes !== null
                  ? t("examWorkspace.publish.scheduleDuration", "共 {{duration}}", {
                      duration: formatExamDuration(durationMinutes, t),
                    })
                  : t("examWorkspace.publish.readiness.scheduleMissing", "需設定有效的開始與結束時間")}
              </span>
            </div>
          </li>

          <li className={styles.checkItem}>
            <span className={styles.checkIcon} data-tone={questionCount > 0 ? "done" : "warning"}>
              {questionCount > 0 ? (
                <CheckmarkFilled size={15} aria-hidden="true" />
              ) : (
                <WarningAlt size={15} aria-hidden="true" />
              )}
            </span>
            <div className={styles.checkBody}>
              <span className={styles.checkLabel}>
                {t("examWorkspace.publish.readiness.questions", "試題內容")}
              </span>
              <span className={styles.checkDetail}>
                {questionCount > 0 ? (
                  t("examWorkspace.publish.readiness.questionCount", "已加入 {{count}} 題", {
                    count: questionCount,
                  })
                ) : (
                  <>
                    <span>{t("examWorkspace.publish.readiness.noQuestions", "尚未新增題目")}</span>
                    {onGoCompose ? (
                      <button
                        type="button"
                        data-navigation=""
                        className={styles.inlineLink}
                        onClick={onGoCompose}
                      >
                        {t("examWorkspace.publish.readiness.goCompose", "前往出題")}
                      </button>
                    ) : null}
                  </>
                )}
              </span>
            </div>
          </li>

          <li className={styles.checkItem}>
            <span className={styles.checkIcon} data-tone="done">
              <CheckmarkFilled size={15} aria-hidden="true" />
            </span>
            <div className={styles.checkBody}>
              <span className={styles.checkLabel}>
                {t("examWorkspace.publish.readiness.mode", "考場規則")}
              </span>
              <span className={styles.checkDetail}>{presetLabels[presetId]}</span>
            </div>
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>
          {t("examWorkspace.publish.studentCardPreviewTitle", "學生在教室看到的樣子")}
        </h3>
        <div className={styles.studentCard}>
          <div className={styles.studentDate}>
            <span className={styles.studentMonth}>{monthLabel}</span>
            <span className={styles.studentDay}>{dayLabel}</span>
          </div>
          <div className={styles.studentInfo}>
            <span className={styles.studentTitle}>
              {name.trim() || t("examWorkspace.publish.untitled", "未命名考試")}
            </span>
            <span className={styles.studentMeta}>
              {Number.isFinite(endMs)
                ? t("examWorkspace.publish.previewCardEnds", "{{time}} 截止", {
                    time: endTimeLabel,
                  })
                : endTimeLabel}
              {contestType === "paper_exam"
                ? ` · ${t("examWorkspace.types.paper_exam", "紙本考卷")}`
                : ""}
            </span>
          </div>
          <span className={styles.studentCta} aria-hidden="true">
            {t("examWorkspace.publish.previewCardEnter", "進入考試")}
          </span>
        </div>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>
          {t("examWorkspace.publish.journeyTitle", "學生進場流程")}
        </h3>
        <ol className={styles.journey}>
          {journeySteps.map((step, index) => {
            let title = "";
            let hint = "";
            if (step.key === "open") {
              title = t("examWorkspace.publish.journey.openTitle", "在教室點選「進入考試」");
              hint = step.hasSchedule
                ? t("examWorkspace.publish.journey.openScheduled", "依排程時間自動開放作答")
                : t("examWorkspace.publish.journey.openUnscheduled", "請先設定開始與結束時間");
            } else if (step.key === "attendance") {
              title = t("examWorkspace.publish.journey.attendanceTitle", "掃描教室 QR 完成簽到");
              hint =
                step.photoPolicy === "room_and_selfie"
                  ? t("examWorkspace.publish.journey.attendanceBoth", "需拍攝本人與現場環境照片")
                  : t("examWorkspace.publish.journey.attendanceRoom", "需拍攝現場環境照片作為佐證");
            } else if (step.key === "proctorCheck") {
              title = t("examWorkspace.publish.journey.proctorTitle", "考前防作弊環境檢查");
              hint = step.webcamRequired
                ? t("examWorkspace.publish.journey.proctorWebcam", "檢查全螢幕、螢幕分享與 Webcam 鏡頭")
                : t("examWorkspace.publish.journey.proctorScreen", "檢查全螢幕與螢幕分享（免開鏡頭）");
            } else {
              title = t("examWorkspace.publish.journey.takeTitle", "開始作答");
              const durationPart =
                step.durationMinutes !== null
                  ? t("examWorkspace.publish.journey.takeDuration", "作答 {{duration}}", {
                      duration: formatExamDuration(step.durationMinutes, t),
                    })
                  : null;
              const rejoinPart = step.allowMultipleJoins
                ? t("examWorkspace.publish.journey.rejoinYes", "斷線可重入")
                : t("examWorkspace.publish.journey.rejoinNo", "僅限單次進入");
              const scoreboardPart = step.scoreboardVisibleDuringContest
                ? t("examWorkspace.publish.journey.scoreboardYes", "顯示排行榜")
                : t("examWorkspace.publish.journey.scoreboardNo", "隱藏排行榜");
              hint = [durationPart, rejoinPart, scoreboardPart].filter(Boolean).join(" · ");
            }

            return (
              <li key={step.key} className={styles.journeyStep}>
                <span className={styles.stepIndex} aria-hidden="true">
                  {index + 1}
                </span>
                <div className={styles.stepBody}>
                  <span className={styles.stepTitle}>{title}</span>
                  <span className={styles.stepHint}>{hint}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </aside>
  );
}
