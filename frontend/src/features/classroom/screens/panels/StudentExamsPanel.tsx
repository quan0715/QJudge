import { useMemo } from "react";
import { ChevronRight, Pin } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type {
  BoundContest,
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import { Button, ExamTypeIllustration, ListRow, Numeral, SectionHeader, Tag } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import {
  examRowDateMs,
  groupClassroomExams,
  type ClassroomExamGroup,
} from "../../domain/classroomExamGroups";
import styles from "./StudentExamsPanel.module.scss";

const ANNOUNCEMENT_LIMIT = 4;

interface StudentExamsPanelProps {
  classroom: ClassroomDetail;
  /** null while loading or after the request failed. */
  myResults: ClassroomMyResult[] | null;
  nowMs: number;
  hideDescription?: boolean;
  hideAnnouncementsRail?: boolean;
  onEnterExam: (contestId: string) => void;
  onPreviewExam: (contest: BoundContest) => void;
  onViewAllAnnouncements: () => void;
  onViewAnnouncement: (announcement: ClassroomAnnouncement) => void;
}

export const StudentExamsPanel: React.FC<StudentExamsPanelProps> = ({
  classroom,
  myResults,
  nowMs,
  hideDescription = false,
  hideAnnouncementsRail = false,
  onEnterExam,
  onPreviewExam,
  onViewAllAnnouncements,
  onViewAnnouncement,
}) => {
  const { t, i18n } = useTranslation("classroom");
  const language = i18n?.language || "zh-TW";

  const groups = useMemo(
    () => groupClassroomExams(classroom.contests, nowMs),
    [classroom.contests, nowMs],
  );
  const resultById = useMemo(
    () => new Map((myResults ?? []).map((result) => [result.contestId, result])),
    [myResults],
  );
  const announcements = useMemo(
    () =>
      [...classroom.announcements].sort(
        (a, b) => Number(b.isPinned) - Number(a.isPinned),
      ),
    [classroom.announcements],
  );

  const monthFormat = new Intl.DateTimeFormat(language, { month: "short" });
  const dateFormat = new Intl.DateTimeFormat(language, { month: "numeric", day: "numeric" });
  const timeFormat = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayFormat = new Intl.DateTimeFormat(language, { month: "2-digit", day: "2-digit" });

  const formatShort = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    return `${dateFormat.format(ms)} ${timeFormat.format(ms)}`;
  };

  const endedTrailing = (contest: BoundContest) => {
    const result = resultById.get(contest.contestId);
    if (!contest.resultsPublished && !contest.individualDurationMinutes) {
      return <Tag>{t("exams.resultsUnpublished", "成績未公布")}</Tag>;
    }
    if (result?.judging) {
      return <Tag>{t("exams.judging", "評測中")}</Tag>;
    }
    if (myResults === null) {
      if (contest.individualDurationMinutes) return null;
      return <Tag tone="success">{t("exams.resultsPublished", "成績已公布")}</Tag>;
    }
    if (!result || result.score === null) {
      return <Tag>{t("exams.absent", "未參加")}</Tag>;
    }
    return (
      <Numeral
        ink
        size="md"
        value={formatScoreCompact(result.score)}
        suffix={` / ${formatScoreCompact(result.maxScore)}`}
      />
    );
  };

  const renderFocusCard = (contest: BoundContest, group: "running" | "upcoming", wide: boolean) => {
    const stamp = examRowDateMs(contest, group);
    const date = stamp === null ? null : new Date(stamp);
    const typeLabel =
      contest.contestType === "paper_exam"
        ? t("exams.paper", "紙本")
        : t("exams.coding", "程式");

    let schedule: string | null = null;
    let action: React.ReactNode = null;
    let showChevron = false;

    if (group === "running") {
      const ends = formatShort(contest.contestEndTime);
      schedule = contest.individualDurationMinutes
        ? t("exams.individual", "限時 {{minutes}} 分鐘 · {{time}} 截止", { minutes: contest.individualDurationMinutes, time: ends })
        : ends ? t("exams.endsAt", "{{time}} 截止", { time: ends }) : null;
      if (resultById.get(contest.contestId)?.submitted) {
        action = contest.individualDurationMinutes
          ? endedTrailing(contest)
          : <Tag tone="success">{t("exams.submitted", "已交卷")}</Tag>;
        showChevron = true;
      } else {
        action = (
          <Button
            kind="primary"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              onEnterExam(contest.contestId);
            }}
          >
            {t("exams.enter", "進入考試")}
          </Button>
        );
      }
    } else {
      const starts = formatShort(contest.contestStartTime);
      schedule = starts ? t("exams.startsAt", "{{time}} 開始", { time: starts }) : null;
      action = <Tag>{t("exams.notStarted", "未開始")}</Tag>;
      showChevron = true;
    }

    return (
      <div
        key={contest.contestId}
        className={styles.focusCard}
        data-exam-row=""
        data-exam-focus=""
        data-tone={group}
        data-layout={wide ? "wide" : "grid"}
        onClick={() => onPreviewExam(contest)}
      >
        <div className={styles.focusMain}>
          <div className={styles.focusEyebrow}>
            <ExamTypeIllustration type={contest.contestType} size="sm" />
            <span className={styles.focusTypeLabel}>{typeLabel}</span>
            {date && (
              <span className={styles.focusDate}>
                {monthFormat.format(date)} {date.getDate()}
              </span>
            )}
          </div>
          <button
            type="button"
            className={styles.focusTitleButton}
            onClick={(event) => {
              event.stopPropagation();
              onPreviewExam(contest);
            }}
          >
            {contest.contestName}
          </button>
          {schedule && <span className={styles.focusSchedule}>{schedule}</span>}
        </div>
        <div className={styles.focusAside}>
          {action}
          {showChevron && <ChevronRight size={16} className={styles.focusChevron} aria-hidden="true" />}
        </div>
      </div>
    );
  };

  const renderEndedRow = (contest: BoundContest) => {
    const stamp = examRowDateMs(contest, "ended");
    const date = stamp === null ? null : new Date(stamp);
    return (
      <ListRow
        key={contest.contestId}
        month={date ? monthFormat.format(date) : ""}
        day={date ? String(date.getDate()) : "—"}
        leading={<ExamTypeIllustration type={contest.contestType} size="sm" />}
        title={contest.contestName}
        trailing={endedTrailing(contest)}
        showChevron
        onOpen={() => onPreviewExam(contest)}
      />
    );
  };

  const sections: Array<[ClassroomExamGroup, string]> = [
    ["running", t("exams.running", "進行中")],
    ["upcoming", t("exams.upcoming", "即將開始")],
    ["ended", t("exams.ended", "已結束")],
  ];
  const hasExams = sections.some(([group]) => groups[group].length > 0);

  return (
    <div className={styles.split} data-single={hideAnnouncementsRail || undefined}>
      <div className={styles.main}>
        {!hideDescription && classroom.description ? (
          <p className={styles.description}>{classroom.description}</p>
        ) : null}
        {hasExams ? (
          <div className={styles.groups}>
            {sections.map(([group, label]) =>
              groups[group].length > 0 ? (
                <section key={group}>
                  <SectionHeader
                    accent={group === "running" ? "live" : undefined}
                    count={groups[group].length}
                  >
                    {label}
                  </SectionHeader>
                  {group === "running" || group === "upcoming" ? (
                    <div
                      className={styles.focusGrid}
                      data-layout={groups[group].length === 1 ? "wide" : "grid"}
                    >
                      {groups[group].map((contest) =>
                        renderFocusCard(contest, group, groups[group].length === 1),
                      )}
                    </div>
                  ) : (
                    groups[group].map((contest) => renderEndedRow(contest))
                  )}
                </section>
              ) : null,
            )}
          </div>
        ) : (
          <p className={styles.empty}>{t("exams.empty", "尚無考試")}</p>
        )}
      </div>
      {!hideAnnouncementsRail && (
      <aside className={styles.rail} aria-label={t("announcements", "公告")}>
        <SectionHeader count={announcements.length > 0 ? announcements.length : undefined}>
          {t("announcements", "公告")}
        </SectionHeader>
        {announcements.length === 0 ? (
          <p className={styles.railEmpty}>{t("noAnnouncements", "尚無公告")}</p>
        ) : (
          <ul className={styles.announcements}>
            {announcements.slice(0, ANNOUNCEMENT_LIMIT).map((announcement) => (
              <li key={announcement.id}>
                <button
                  type="button"
                  className={styles.announcement}
                  onClick={() => onViewAnnouncement(announcement)}
                >
                  <span className={styles.announcementTitle}>
                    {announcement.isPinned && (
                      <Pin size={12} className={styles.pinIcon} aria-hidden="true" />
                    )}
                    <span className={styles.announcementTitleText}>{announcement.title}</span>
                  </span>
                  <span className={styles.announcementDate}>
                    {dayFormat.format(new Date(announcement.createdAt))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {announcements.length > ANNOUNCEMENT_LIMIT ? (
          <button type="button" className={styles.viewAll} onClick={onViewAllAnnouncements}>
            {t("exams.viewAll", "查看全部")}
          </button>
        ) : null}
      </aside>
      )}
    </div>
  );
};
