import { useMemo } from "react";
import { Pin } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type {
  BoundContest,
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import {
  ArrowRight,
  GridColumn,
  GridLayout,
  Numeral,
  SectionHeader,
  StatusIndicator,
  TextLink,
} from "@/shared/ui/kit";
import { StudentExamStatusLabel } from "@/features/contest/components/StudentExamStatusLabel";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import type { ClassroomExamGroup } from "../../domain/classroomExamGroups";
import { ClassroomExamList, type ClassroomExamRowContent } from "../../components/ClassroomExamList";
import styles from "./StudentExamsPanel.module.scss";

const ANNOUNCEMENT_LIMIT = 4;

interface StudentExamsPanelProps {
  classroom: ClassroomDetail;
  /** null while loading or after the request failed. */
  myResults: ClassroomMyResult[] | null;
  nowMs: number;
  hideDescription?: boolean;
  hideAnnouncementsRail?: boolean;
  /** Opens the exam's page; every row is the way in, whatever state the exam is in. */
  onEnterExam: (contestId: string) => void;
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
  onViewAllAnnouncements,
  onViewAnnouncement,
}) => {
  const { t, i18n } = useTranslation("classroom");
  const language = i18n?.language || "zh-TW";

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
    // An individually timed exam scores each student as they hand in, without a class-wide publication.
    if (!contest.resultsPublished && !contest.individualDurationMinutes && !contest.automaticResults) {
      return <StudentExamStatusLabel status="unpublished" />;
    }
    if (contest.automaticResults && !contest.individualDurationMinutes && !contest.resultsPublished &&
        result?.score == null) {
      if (result?.submitted) return <StudentExamStatusLabel status="judging" />;
      return <StudentExamStatusLabel status={myResults === null || result?.judging ? "collecting" : "absent"} />;
    }
    if (result?.judging) {
      return <StatusIndicator tone="accent">{t("exams.judging", "評測中")}</StatusIndicator>;
    }
    if (myResults === null) {
      return contest.individualDurationMinutes ? null : <StudentExamStatusLabel status="published" />;
    }
    if (!result || result.score === null) {
      return <StudentExamStatusLabel status="absent" />;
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

  /** A row's schedule and action; the shared list draws the rest the same way teachers see it. */
  const describe = (contest: BoundContest, group: ClassroomExamGroup): ClassroomExamRowContent => {
    if (group === "ended" || group === "drafts") return { trailing: endedTrailing(contest) };
    const typeLabel =
      contest.contestType === "paper_exam"
        ? t("exams.paper", "一般測驗")
        : t("exams.coding", "程式");
    const time = formatShort(group === "running" ? contest.contestEndTime : contest.contestStartTime);
    const schedule = !time
      ? null
      : group === "upcoming"
        ? t("exams.startsAt", "{{time}} 開始", { time })
        : contest.individualDurationMinutes
          ? t("exams.individual", "限時 {{minutes}} 分鐘 · {{time}} 截止", { minutes: contest.individualDurationMinutes, time })
          : t("exams.endsAt", "{{time}} 截止", { time });
    const meta = schedule ? `${typeLabel} · ${schedule}` : typeLabel;
    if (group === "upcoming") return { meta, trailing: <StudentExamStatusLabel status="upcoming" /> };
    if (resultById.get(contest.contestId)?.submitted) {
      return {
        meta,
        trailing: contest.individualDurationMinutes ? endedTrailing(contest) : <StudentExamStatusLabel status="submitted" />,
      };
    }
    return {
      meta,
      hideChevron: true,
      trailing: (
        <TextLink as="span" icon={<ArrowRight aria-hidden="true" />}>
          <span data-action-label="">{t("exams.enter", "進入考試")}</span>
        </TextLink>
      ),
    };
  };

  const sections = [
    ["running", t("exams.running", "進行中")],
    ["upcoming", t("exams.upcoming", "即將開始")],
    ["ended", t("exams.ended", "已結束")],
  ] as const;

  return (
    <GridLayout>
      <GridColumn md={hideAnnouncementsRail ? 8 : 5} lg={hideAnnouncementsRail ? 16 : 12}>
        {!hideDescription && classroom.description ? (
          <p className={styles.description}>{classroom.description}</p>
        ) : null}
        <ClassroomExamList
          contests={classroom.contests}
          nowMs={nowMs}
          sections={sections}
          emptyLabel={t("exams.empty", "尚無考試")}
          describe={describe}
          onOpen={(contest) => onEnterExam(contest.contestId)}
        />
      </GridColumn>
      {!hideAnnouncementsRail && (
        <GridColumn md={3} lg={4}>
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
                        <span className={styles.announcementTitleText}>{announcement.title}</span>
                        {announcement.isPinned && (
                          <Pin size={12} className={styles.pinIcon} aria-hidden="true" />
                        )}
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
        </GridColumn>
      )}
    </GridLayout>
  );
};
