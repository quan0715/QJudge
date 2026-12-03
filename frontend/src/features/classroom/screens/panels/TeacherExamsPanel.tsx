import { useMemo } from "react";
import { Button, Tag } from "@carbon/react";
import { Add } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { BoundContest, ClassroomDetail } from "@/core/entities/classroom.entity";
import { formatDate } from "@/shared/utils/format";
import { ExamRow, ExamRowList } from "../../components/ExamRow";
import {
  examRowDateMs,
  groupClassroomExams,
  type ClassroomExamGroup,
} from "../../domain/classroomExamGroups";
import styles from "./ExamsPanel.module.scss";

interface TeacherExamsPanelProps {
  classroom: ClassroomDetail;
  nowMs: number;
  onOpenContest: (contestId: string) => void;
  onCreateContest: () => void;
}

const shortTime = (iso: string) =>
  iso ? formatDate(iso, { includeYear: false, includeSeconds: false }) : "";

export const TeacherExamsPanel: React.FC<TeacherExamsPanelProps> = ({
  classroom,
  nowMs,
  onOpenContest,
  onCreateContest,
}) => {
  const { t } = useTranslation("classroom");
  const groups = useMemo(
    () => groupClassroomExams(classroom.contests, nowMs),
    [classroom.contests, nowMs],
  );

  const submittedText = (contest: BoundContest) =>
    contest.submittedCount === null
      ? null
      : t("exams.submittedProgress", "{{submitted}} / {{total}} 交卷", {
          submitted: contest.submittedCount,
          total: contest.participantCount,
        });

  const timeRange = (contest: BoundContest) => {
    const range = t("exams.timeRange", "{{start}} – {{end}}", {
      start: shortTime(contest.contestStartTime),
      end: shortTime(contest.contestEndTime),
    });
    return contest.contestType === "paper_exam" ? `${range} · ${t("exams.paper", "紙本")}` : range;
  };

  const renderRow = (contest: BoundContest, group: ClassroomExamGroup) => {
    let meta: React.ReactNode = null;
    let trailing: React.ReactNode = null;
    let progress: number | undefined;
    if (group === "running") {
      meta = timeRange(contest);
      const text = submittedText(contest);
      trailing = text ? <span className={styles.progressCount}>{text}</span> : null;
      if (contest.submittedCount !== null && contest.participantCount > 0) {
        progress = contest.submittedCount / contest.participantCount;
      }
    } else if (group === "upcoming") {
      meta = timeRange(contest);
      trailing = <Tag type="gray" size="sm">{t("exams.published", "已發布")}</Tag>;
    } else if (group === "drafts") {
      meta = t("exams.unpublished", "未發布");
      trailing = <Tag type="gray" size="sm">{t("exams.draft", "草稿")}</Tag>;
    } else {
      meta = submittedText(contest);
      trailing = (
        <Tag type="gray" size="sm">
          {contest.resultsPublished
            ? t("exams.resultsPublished", "成績已公布")
            : t("exams.resultsUnpublished", "成績未公布")}
        </Tag>
      );
    }
    return (
      <ExamRow
        key={contest.contestId}
        dateMs={examRowDateMs(contest, group)}
        title={contest.contestName}
        meta={meta}
        trailing={trailing}
        progress={progress}
        onClick={() => onOpenContest(contest.contestId)}
      />
    );
  };

  const sections: Array<[ClassroomExamGroup, string]> = [
    ["running", t("exams.running", "進行中")],
    ["upcoming", t("exams.upcoming", "即將開始")],
    ["drafts", t("exams.drafts", "草稿")],
    ["ended", t("exams.ended", "已結束")],
  ];
  const hasExams = sections.some(([group]) => groups[group].length > 0);

  return (
    <div className={styles.main}>
      <div className={styles.head}>
        {classroom.description ? (
          <p className={styles.description}>{classroom.description}</p>
        ) : null}
        <Button
          kind="primary"
          size="md"
          renderIcon={Add}
          data-testid="classroom-create-contest-btn"
          onClick={onCreateContest}
        >
          {t("exams.create", "建立考試")}
        </Button>
      </div>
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
  );
};
