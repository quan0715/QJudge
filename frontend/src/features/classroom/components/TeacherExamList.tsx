import { ChevronRight } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { BoundContest } from "@/core/entities/classroom.entity";
import { ExamTypeIllustration, ListRow, Numeral, SectionHeader, Tag } from "@/shared/ui/kit";
import { examRowDateMs, groupClassroomExams, type ClassroomExamGroup } from "../domain/classroomExamGroups";
import styles from "../screens/TeacherClassroomScreen.module.scss";

type Props = { contests: BoundContest[]; nowMs: number; onOpen: (contestId: string) => void };
const sections = [
  ["running", "進行中"], ["upcoming", "即將開始"], ["drafts", "草稿"], ["ended", "已結束"],
] as const;

export function TeacherExamList({ contests, nowMs, onOpen }: Props) {
  const { t, i18n } = useTranslation("classroom");
  const groups = groupClassroomExams(contests, nowMs);
  const language = i18n?.language || "zh-TW";
  const monthFormat = new Intl.DateTimeFormat(language, { month: "short" });
  const dateFormat = new Intl.DateTimeFormat(language, { month: "numeric", day: "numeric" });
  const timeFormat = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  function formatSchedule(exam: BoundContest) {
    const start = Date.parse(exam.contestStartTime);
    const end = Date.parse(exam.contestEndTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    return (
      dateFormat.format(start) +
      " " +
      timeFormat.format(start) +
      " – " +
      (dateFormat.format(start) === dateFormat.format(end) ? "" : dateFormat.format(end) + " ") +
      timeFormat.format(end)
    );
  }

  function renderFocusCard(exam: BoundContest, group: "running" | "upcoming", wide: boolean) {
    const stamp = examRowDateMs(exam, group);
    const date = stamp === null ? null : new Date(stamp);
    const start = Date.parse(exam.contestStartTime);
    const schedule = formatSchedule(exam);
    const typeLabel =
      exam.contestType === "paper_exam"
        ? t("exams.paperExam", "紙本考試")
        : t("exams.codingExam", "程式考試");

    let aside: React.ReactNode = null;
    if (group === "running" && exam.submittedCount !== null) {
      const pct =
        exam.participantCount > 0
          ? Math.min(100, Math.round((exam.submittedCount / exam.participantCount) * 100))
          : 0;
      aside = (
        <div className={styles.focusProgress}>
          <Numeral
            size={wide ? "lg" : "md"}
            value={exam.submittedCount}
            suffix={t("classroomPage.submittedSuffix", "/ {{total}} 交卷", { total: exam.participantCount })}
          />
          <div className={styles.focusProgressTrack} aria-hidden="true">
            <div
              className={styles.focusProgressFill}
              style={{ width: `${pct}%`, minWidth: exam.submittedCount > 0 ? "4px" : undefined }}
            />
          </div>
        </div>
      );
    } else if (group === "upcoming" && Number.isFinite(start)) {
      aside = <Tag>{timeFormat.format(start)}</Tag>;
    }

    return (
      <button
        key={exam.contestId}
        type="button"
        className={styles.focusCard}
        data-exam-focus=""
        data-tone={group}
        data-layout={wide ? "wide" : "grid"}
        aria-label={exam.contestName}
        onClick={() => onOpen(exam.contestId)}
      >
        <div className={styles.focusMain}>
          <div className={styles.focusEyebrow}>
            <ExamTypeIllustration type={exam.contestType} size="sm" />
            <span className={styles.focusTypeLabel}>{typeLabel}</span>
            {date && (
              <span className={styles.focusDate}>
                {monthFormat.format(date)} {date.getDate()}
              </span>
            )}
          </div>
          <span className={styles.focusTitle}>{exam.contestName}</span>
          {schedule && <span className={styles.focusSchedule}>{schedule}</span>}
        </div>
        <div className={styles.focusAside}>
          {aside}
          <ChevronRight size={16} className={styles.focusChevron} aria-hidden="true" />
        </div>
      </button>
    );
  }

  function renderRow(exam: BoundContest, group: ClassroomExamGroup) {
    const stamp = examRowDateMs(exam, group);
    const date = stamp === null ? null : new Date(stamp);
    let meta;
    let trailing;
    if (group === "drafts") {
      meta = t("exams.unpublished", "未發布") + (exam.contestType === "paper_exam" ? " · " + t("exams.paper", "紙本") : "");
      trailing = <Tag>{t("classroomPage.status.draft", "草稿")}</Tag>;
    } else {
      if (exam.submittedCount !== null) meta = t("exams.submittedProgress", "{{submitted}} / {{total}} 交卷", { submitted: exam.submittedCount, total: exam.participantCount });
      trailing = exam.resultsPublished
        ? <Tag tone="success">{t("classroomPage.status.resultsPublished", "成績已公布")}</Tag>
        : <Tag>{t("classroomPage.status.resultsUnpublished", "成績未公布")}</Tag>;
    }
    return <ListRow key={exam.contestId} month={date ? monthFormat.format(date) : ""} day={date ? String(date.getDate()) : "—"}
      leading={<ExamTypeIllustration type={exam.contestType} size="sm" />}
      title={exam.contestName} meta={meta} trailing={trailing} onOpen={() => onOpen(exam.contestId)} />;
  }

  if (!contests.length) return <p>{t("exams.empty", "尚無考試")}</p>;
  return <div className={styles.groups}>{sections.map(([group, fallback]) => groups[group].length > 0 && (
    <section key={group}>
      <SectionHeader accent={group === "running" ? "live" : undefined} count={groups[group].length}>
        {t("classroomPage.groups." + group, fallback)}
      </SectionHeader>
      {group === "running" || group === "upcoming" ? (
        <div
          className={styles.focusGrid}
          data-layout={groups[group].length === 1 ? "wide" : "grid"}
        >
          {groups[group].map((exam) => renderFocusCard(exam, group, groups[group].length === 1))}
        </div>
      ) : (
        groups[group].map((exam) => renderRow(exam, group))
      )}
    </section>
  ))}</div>;
}
