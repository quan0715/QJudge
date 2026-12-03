import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { exportContestResults } from "@/infrastructure/api/repositories/contestExports.repository";
import { Button, ConfirmDialog } from "@/shared/ui/kit";
import GradeAppealsPanel from "../../../components/GradeAppealsPanel";
import AdminExamResultOverview from "../../../components/admin/statistics/AdminExamResultOverview";
import AdminQuestionStatsGallery from "../../../components/admin/statistics/AdminQuestionStatsGallery";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import type { AdminPanelProps } from "../../../modules/types";
import AdminStandingsScreen from "../../admin/panels/AdminStandingsScreen";
import { useGradingData } from "../../settings/grading";
import GradingMatrixViewScreen from "../../settings/grading/GradingMatrixViewScreen";
import { ExamHeaderActions } from "../ExamWorkspaceSlots";
import styles from "./PublishResults.module.scss";

function PaperResults({ contestId, version }: { contestId: string; version: number }) {
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const { participants } = useContestAdmin();
  const { questionProgress, students, answersByQuestion } = useGradingData({ participantsOverride: participants, refetchOnParticipantsChange: false });
  return <>
    <GradingMatrixViewScreen fit="content" questionProgress={questionProgress} students={students} answersByQuestion={answersByQuestion}
      onSelectCell={(question, student) => {
        if (classroomId) navigate({ pathname: examStepPath(classroomId, contestId, "grade"),
          search: new URLSearchParams({ grading_mode: "manual", grading_question: question, grading_student: student }).toString() });
      }} />
    <GradeAppealsPanel contestId={contestId} refreshKey={version} />
  </>;
}

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { refreshAllAdminData } = useContestAdmin();
  const [version, setVersion] = useState(0);
  const result = useContestResultDashboard(contest, version);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!contest) return null;
  const published = contest.resultsPublished;
  const label = t(published ? "examWorkspace.results.retract" : "examWorkspace.results.release");
  async function act(exporting = false) {
    if (busy) return;
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      if (exporting) await exportContestResults(contestId);
      else {
        await updateContest(contestId, { resultsPublished: !published });
        await Promise.all([refreshContest(), refreshAllAdminData()]);
        setVersion((previous) => previous + 1);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("examWorkspace.saveFailed"));
    } finally {
      setBusy(false);
    }
  }
  return <div className={styles.results}>
    <ExamHeaderActions>
      <Button disabled={busy} onClick={() => void act(true)}>{t("adminOverview.screen.actions.export")}</Button>
      <Button kind={published ? "secondary" : "primary"} disabled={busy} onClick={() => setConfirming(true)}>{label}</Button>
    </ExamHeaderActions>
    {error && <p role="alert">{error}</p>}
    <AdminExamResultOverview ink dashboard={result.data} loading={result.loading} error={result.error} />
    <AdminQuestionStatsGallery embedded rows contestType={contest.contestType} dashboard={result.data} loading={result.loading}
      error={result.error} loadQuestionDetail={result.loadQuestionDetail} detailLoadingIds={result.detailLoadingIds} detailErrors={result.detailErrors} />
    {contest.contestType === "paper_exam" ? <PaperResults contestId={contestId} version={version} />
      : <AdminStandingsScreen embedded contestId={contestId} contest={contest} />}
    <ConfirmDialog open={confirming} title={label} body={t(published ? "examWorkspace.results.retractBody" : "examWorkspace.results.releaseBody")}
      confirmLabel={label} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
