import { useRef, useState } from "react";
import { Button, InlineNotification } from "@carbon/react";
import { ArrowRight } from "@carbon/icons-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useContest } from "../../contexts/ContestContext";
import { getClassroomContestDashboardPath, getClassroomContestPrecheckPath, getExamReceiptPath } from "../../domain/contestRoutePolicy";
import { getContestTypeModule } from "../../modules/registry";
import { enterExamUseCase } from "@/core/usecases/exam/enterExam.usecase";
import { examSessionRepository } from "@/infrastructure/api/repositories/exam.repository";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

export default function ExamWelcomeScreen() {
  const { t } = useTranslation("contest");
  const { contest, loading } = useContest();
  const { classroomId, contestId } = useParams();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (loading) return <PageLoading fullScreen />;
  if (!classroomId || !contestId) return <Navigate to="/dashboard" replace />;
  if (!contest) return <Navigate to={getClassroomContestDashboardPath(classroomId, contestId)} replace />;
  if (contest.examStatus === "submitted" && !contest.allowMultipleJoins) {
    return <Navigate to={getExamReceiptPath(classroomId, contestId)} replace />;
  }

  const begin = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const answeringEntryPath = getContestTypeModule(contest.contestType).student.getAnsweringEntryPath(contestId, { ...contest, boundClassroomId: classroomId });
    const result = await enterExamUseCase({
      contestId, cheatDetectionEnabled: contest.cheatDetectionEnabled,
      answeringEntryPath, precheckPath: getClassroomContestPrecheckPath(classroomId, contestId),
    }, examSessionRepository);
    if (result.success && result.navigateTo) {
      navigate(result.navigateTo, { replace: true });
    } else {
      setError(result.error || t("error.startExamFailed"));
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.welcome}>
        <div className={styles.welcomeContent}>
          <ExamStepTitle title={t("precheck.welcome")} />
          <p>{contest.name}</p>
          <div className={styles.preferences}><ExamPreferences /></div>
          {error && <InlineNotification kind="error" title={error} hideCloseButton />}
          <Button renderIcon={ArrowRight} disabled={busy} onClick={begin}>
            {t(contest.cheatDetectionEnabled ? "precheck.prepare" : "precheck.begin")}
          </Button>
          <div className={styles.attribution}><BrandLockup size={16} /></div>
        </div>
      </div>
    </main>
  );
}
