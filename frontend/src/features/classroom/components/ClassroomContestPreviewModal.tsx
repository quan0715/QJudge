import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Calendar, Close, Time, UserMultiple } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { getBoundContestTimeRange, type BoundContest } from "@/core/entities/classroom.entity";
import { getContestState, getContestStateLabel } from "@/core/entities/contest.entity";
import { Button, ExamTypeIllustration, Tag } from "@/shared/ui/kit";
import styles from "./ClassroomContestPreviewModal.module.scss";

interface ClassroomContestPreviewModalProps {
  contest: BoundContest | null;
  open: boolean;
  onClose: () => void;
  onEnterContest: (contestId: string) => void;
}

export function ClassroomContestPreviewModal({
  contest,
  open,
  onClose,
  onEnterContest,
}: ClassroomContestPreviewModalProps) {
  const { t, i18n } = useTranslation("classroom");
  const { t: tc } = useTranslation("common");
  const opener = useRef<HTMLElement | null>(null);

  if (!contest) return null;

  const { startMs, endMs } = getBoundContestTimeRange(contest);
  const state = getContestState({
    status: contest.contestStatus,
    startTime: Number.isNaN(startMs) ? undefined : new Date(startMs).toISOString(),
    endTime: Number.isNaN(endMs) ? undefined : new Date(endMs).toISOString(),
  });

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
      : t("activitySchedule.previewTypeExam", "考試");
  const description = contest.contestDescription?.trim();

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.dialog}
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
          }}
        >
          <div className={styles.header}>
            <div className={styles.headerStart}>
              <ExamTypeIllustration type={contest.contestType} size="sm" />
              <Dialog.Title className={styles.title}>{contest.contestName}</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className={styles.closeButton}
                aria-label={tc("button.close", "關閉")}
              >
                <Close size={16} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className={styles.tags}>
            <Tag tone={state === "running" ? "success" : "neutral"}>
              {getContestStateLabel(state)}
            </Tag>
            <Tag>{typeLabel}</Tag>
          </div>

          <dl className={styles.meta}>
            <div className={styles.metaItem}>
              <dt>
                <Calendar size={14} aria-hidden="true" />
                {t("activitySchedule.previewStartTime", "開始時間")}
              </dt>
              <dd>{formatTimestamp(contest.contestStartTime || contest.boundAt)}</dd>
            </div>
            <div className={styles.metaItem}>
              <dt>
                <Time size={14} aria-hidden="true" />
                {t("activitySchedule.previewEndTime", "結束時間")}
              </dt>
              <dd>{formatTimestamp(contest.contestEndTime || contest.boundAt)}</dd>
            </div>
            <div className={styles.metaItem}>
              <dt>
                <UserMultiple size={14} aria-hidden="true" />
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

          <div className={styles.actions}>
            <Button kind="secondary" onClick={onClose}>
              {tc("button.cancel", "取消")}
            </Button>
            <Button kind="primary" onClick={() => onEnterContest(contest.contestId)}>
              {t("activitySchedule.previewEnter", "前往考試")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
