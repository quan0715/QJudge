import { useMemo } from "react";
import { Button, Tag } from "@carbon/react";
import { useTranslation } from "react-i18next";
import type {
  BoundContest,
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import { formatDate } from "@/shared/utils/format";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { ExamRow, ExamRowList } from "../../components/ExamRow";
import {
  examRowDateMs,
  groupClassroomExams,
  type ClassroomExamGroup,
} from "../../domain/classroomExamGroups";
import styles from "./ExamsPanel.module.scss";

const ANNOUNCEMENT_LIMIT = 4;

interface StudentExamsPanelProps {
  classroom: ClassroomDetail;
  /** null while loading or after the request failed. */
  myResults: ClassroomMyResult[] | null;
  nowMs: number;
  onEnterExam: (contestId: string) => void;
  onPreviewExam: (contest: BoundContest) => void;
  onViewAllAnnouncements: () => void;
  onViewAnnouncement: (announcement: ClassroomAnnouncement) => void;
}

const shortTime = (iso: string) =>
  iso ? formatDate(iso, { includeYear: false, includeSeconds: false }) : "";

export const StudentExamsPanel: React.FC<StudentExamsPanelProps> = ({
  classroom,
  myResults,
  nowMs,
  onEnterExam,
  onPreviewExam,
  onViewAllAnnouncements,
  onViewAnnouncement,
}) => {
  const { t, i18n } = useTranslation("classroom");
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
  const dayFormat = new Intl.DateTimeFormat(i18n.language || "zh-TW", {
    month: "2-digit",
    day: "2-digit",
  });

  const endedTrailing = (contest: BoundContest) => {
    if (!contest.resultsPublished) {
      return <Tag type="gray" size="sm">{t("exams.resultsUnpublished", "成績未公布")}</Tag>;
    }
    if (myResults === null) {
      return <Tag type="gray" size="sm">{t("exams.resultsPublished", "成績已公布")}</Tag>;
    }
    const result = resultById.get(contest.contestId);
    if (!result || result.score === null) {
      return <Tag type="gray" size="sm">{t("exams.absent", "未參加")}</Tag>;
    }
    return (
      <span className={styles.score}>
        {formatScoreCompact(result.score)}
        <span className={styles.scoreMax}> / {formatScoreCompact(result.maxScore)}</span>
      </span>
    );
  };

  const renderRow = (contest: BoundContest, group: ClassroomExamGroup) => {
    let meta: React.ReactNode = null;
    let trailing: React.ReactNode = null;
    if (group === "running") {
      meta = t("exams.endsAt", "{{time}} 截止", { time: shortTime(contest.contestEndTime) });
      trailing = resultById.get(contest.contestId)?.submitted ? (
        <Tag type="gray" size="sm">{t("exams.submitted", "已交卷")}</Tag>
      ) : (
        <Button kind="primary" size="sm" onClick={() => onEnterExam(contest.contestId)}>
          {t("exams.enter", "進入考試")}
        </Button>
      );
    } else if (group === "upcoming") {
      const startsAt = t("exams.startsAt", "{{time}} 開始", {
        time: shortTime(contest.contestStartTime),
      });
      meta =
        contest.contestType === "paper_exam"
          ? `${startsAt} · ${t("exams.paper", "紙本")}`
          : startsAt;
      trailing = <Tag type="gray" size="sm">{t("exams.notStarted", "未開始")}</Tag>;
    } else {
      trailing = endedTrailing(contest);
    }
    return (
      <ExamRow
        key={contest.contestId}
        dateMs={examRowDateMs(contest, group)}
        title={contest.contestName}
        meta={meta}
        trailing={trailing}
        onClick={() => onPreviewExam(contest)}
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
    <div className={styles.split}>
      <div className={styles.main}>
        {classroom.description ? (
          <p className={styles.description}>{classroom.description}</p>
        ) : null}
        {hasExams ? (
          sections.map(([group, label]) =>
            groups[group].length > 0 ? (
              <section key={group} className={styles.section}>
                <h3 className={styles.sectionLabel}>{label}</h3>
                <ExamRowList>{groups[group].map((contest) => renderRow(contest, group))}</ExamRowList>
              </section>
            ) : null,
          )
        ) : (
          <p className={styles.empty}>{t("exams.empty", "尚無考試")}</p>
        )}
      </div>
      <aside className={styles.rail} aria-label={t("announcements", "公告")}>
        <h3 className={styles.sectionLabel}>{t("announcements", "公告")}</h3>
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
                  <span className={styles.announcementTitle}>{announcement.title}</span>
                  <span className={styles.announcementDate}>
                    {dayFormat.format(new Date(announcement.createdAt))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {announcements.length > ANNOUNCEMENT_LIMIT ? (
          <Button kind="ghost" size="sm" onClick={onViewAllAnnouncements}>
            {t("exams.viewAll", "查看全部")}
          </Button>
        ) : null}
      </aside>
    </div>
  );
};
