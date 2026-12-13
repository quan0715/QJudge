import { ArrowRight } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { getBoundContestTimeRange, type BoundContest, type ClassroomMyResult } from "@/core/entities/classroom.entity";
import { resolveStudentExamStatus } from "@/features/contest/domain/studentExamStatus";
import { StudentExamStatusLabel } from "@/features/contest/components/StudentExamStatusLabel";
import { ExamTypeIllustration } from "@/features/contest/components/ExamTypeIllustration";
import {
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
} from "@/shared/ui/kit";
import styles from "./ClassroomContestPreviewModal.module.scss";

interface ClassroomContestPreviewModalProps {
  contest: BoundContest | null;
  open: boolean;
  onClose: () => void;
  onEnterContest: (contestId: string) => void;
  /** The student's own result, when known; it decides the status and whether the report opens. */
  result?: ClassroomMyResult;
  nowMs: number;
  /** Given for students: a taken exam with published results opens its report instead of the exam. */
  onOpenReport?: (contestId: string) => void;
}

export function ClassroomContestPreviewModal({
  contest,
  open,
  onClose,
  onEnterContest,
  result,
  nowMs,
  onOpenReport,
}: ClassroomContestPreviewModalProps) {
  const { t, i18n } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");

  if (!contest) return null;

  const { startMs, endMs } = getBoundContestTimeRange(contest);
  const status = resolveStudentExamStatus({
    startMs,
    endMs,
    nowMs,
    submitted: result?.submitted ?? false,
    resultsPublished: !!contest.resultsPublished,
    participated: !result || !contest.resultsPublished || result.score !== null,
  });
  const studentStatus = contest.individualDurationMinutes && result?.submitted
    ? result.judging ? "judging" : "submitted"
    : status;
  const report = (contest.individualDurationMinutes
    ? result?.submitted && !result.judging && result.score != null
    : status === "published") && onOpenReport;

  const dateTimeFormat = new Intl.DateTimeFormat(i18n.language || "zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const formatTimestamp = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "—";
    return dateTimeFormat.format(ms);
  };

  const typeLabel =
    contest.contestType === "paper_exam"
      ? t("exams.paper", "紙本")
      : t("exams.coding", "程式");
  const description = contest.contestDescription?.trim();

  return (
    <Dialog open={open} onClose={onClose} className={styles.dialog}>
      <DialogBar>
        <DialogClose label={tc("button.close", "關閉")} />
      </DialogBar>
      <DialogBody>
          <div className={styles.header}>
            <ExamTypeIllustration type={contest.contestType} size="sm" />
            <DialogTitle display className={styles.title}>{contest.contestName}</DialogTitle>
          </div>

          <div className={styles.tags}>
            <StudentExamStatusLabel status={studentStatus} />
            <span className={styles.type}>{contest.individualDurationMinutes
              ? t("exams.individualType", "程式考 · 彈性時段 · {{minutes}} 分鐘", { minutes: contest.individualDurationMinutes })
              : typeLabel}</span>
          </div>

          <dl className={styles.meta}>
            <div className={styles.metaItem}>
              <dt>
                {t("activitySchedule.previewStartTime", "開始時間")}
              </dt>
              <dd>{formatTimestamp(contest.contestStartTime || contest.boundAt)}</dd>
            </div>
            <div className={styles.metaItem}>
              <dt>
                {contest.individualDurationMinutes ? t("exams.cutoff", "截止時間") : t("activitySchedule.previewEndTime", "結束時間")}
              </dt>
              <dd>{formatTimestamp(contest.contestEndTime || contest.boundAt)}</dd>
            </div>
            <div className={styles.metaItem}>
              <dt>
                {t("activitySchedule.previewParticipants", "參與人數")}
              </dt>
              <dd>{contest.participantCount}</dd>
            </div>
          </dl>

          <div className={styles.description}>
            <h3 className={styles.descriptionHeading}>
              {t("activitySchedule.previewDescription", "說明")}
            </h3>
            {description ? (
              <p className={styles.descriptionBody}>{description}</p>
            ) : (
              <p className={styles.descriptionEmpty}>
                {t("activitySchedule.previewDescriptionEmpty", "這場考試目前沒有補充說明。")}
              </p>
            )}
          </div>

      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose}>{tc("button.cancel", "取消")}</DialogCancel>
        {report ? (
          <DialogAction trailingIcon={<ArrowRight />} onClick={() => report(contest.contestId)}>
            {t("exams.openReport", "查看成績報告")}
          </DialogAction>
        ) : (
          <DialogAction trailingIcon={<ArrowRight />} onClick={() => onEnterContest(contest.contestId)}>
            {t("activitySchedule.previewEnter", "前往考試")}
          </DialogAction>
        )}
      </DialogFooter>
    </Dialog>
  );
}
