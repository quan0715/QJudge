import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Download, InformationFilled } from "@popcornt/ui";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Button } from "@/shared/ui/kit";
import { canOpenStudentReport } from "../../../domain/studentExamStatus";
import { StudentExamFrame, StudentExamSection } from "./StudentExamFrame";
import { StudentDomains } from "../../assessmentDomains/StudentDomains";
import { ReportHero } from "./OverviewResults";
import { ReportQuestions } from "./ReportQuestions";
import { OverviewReceipt } from "./OverviewReceipt";
import { OverviewReportDialog } from "./OverviewReportDialog";
import { useStudentOverviewData } from "./useStudentOverviewData";
import styles from "./StudentExamPage.module.scss";

/**
 * The student's graded report, once results are published: the teacher's results dashboard for one
 * student, read top to bottom on one page.
 */
export function StudentExamReport({
  contest,
  onRefreshContest,
}: {
  contest: ContestDetail;
  onRefreshContest?: () => Promise<void>;
}) {
  const { t } = useTranslation("contest");
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const data = useStudentOverviewData(contest, onRefreshContest);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const base = "/classrooms/" + classroomId + "/contest/" + contest.id;
  if (!canOpenStudentReport(contest)) return <Navigate to={base} replace />;

  const sections = [
    { id: "questions", title: t("studentWorkspace.overview.results.perQuestion", "各題得分") },
    { id: "receipt", title: t("studentWorkspace.overview.sections.receipt", "交卷紀錄") },
  ];
  const content: Record<string, React.ReactNode> = {
    questions: <ReportQuestions contest={contest} data={data} />,
    receipt: <OverviewReceipt contest={contest} />,
  };

  return (
    <StudentExamFrame
      report
      contest={contest}
      meta={
        <Button kind="ghost" size="sm" className={styles.metaAction} onClick={() => navigate(base)}>
          <InformationFilled size={16} aria-hidden="true" />
          {t("studentWorkspace.page.examNotes", "考試說明")}
        </Button>
      }
      actions={
        // Wrapped so the phone's floating-button style does not squeeze the block.
        <span className={styles.downloadSlot}>
          <button
            type="button"
            className={styles.download}
            aria-label={t("studentWorkspace.overview.downloadReport", "下載成績報告")}
            onClick={() => setDownloadOpen(true)}
          >
            <Download size={24} aria-hidden="true" />
            <span className={styles.downloadText} aria-hidden="true">
              {t("studentWorkspace.overview.downloadReport", "下載成績報告")}
            </span>
          </button>
        </span>
      }
    >
      <div id="score" className={styles.hero}>
        <ReportHero contest={contest} data={data} />
      </div>
      <StudentDomains contestId={contest.id} published={contest.resultsPublished} />
      {sections.map((section) => (
        <StudentExamSection key={section.id} id={section.id} title={section.title}>
          {content[section.id]}
        </StudentExamSection>
      ))}
      <OverviewReportDialog contestId={contest.id} published open={downloadOpen} onClose={() => setDownloadOpen(false)} />
    </StudentExamFrame>
  );
}
