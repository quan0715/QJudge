import { useRef, useState } from "react";
import { Button, InlineNotification } from "@carbon/react";
import { ArrowRight } from "@carbon/icons-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useContest } from "../../contexts/ContestContext";
import {
  getClassroomContestDashboardPath,
  getClassroomContestPrecheckPath,
  getExamPreviewPrecheckPath,
  getExamPreviewSolvePath,
  getExamReceiptPath,
} from "../../domain/contestRoutePolicy";
import { getClassroomBackPath } from "../../domain/contestAdminPaths";
import { getContestTypeModule } from "../../modules/registry";
import { enterExamUseCase } from "@/core/usecases/exam/enterExam.usecase";
import { examSessionRepository } from "@/infrastructure/api/repositories/exam.repository";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import { ExamStartSequence } from "./ExamStartSequence";
import styles from "./ExamPrecheck.module.scss";

export default function ExamWelcomeScreen({ preview = false }: { preview?: boolean } = {}) {
  const { t } = useTranslation("contest");
  const { contest, loading } = useContest();
  const { classroomId, contestId } = useParams();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [error, setError] = useState("");
  if (loading) return <PageLoading fullScreen />;
  if (!classroomId || !contestId) return <Navigate to={getClassroomBackPath(classroomId)} replace />;
  if (!contest) return <Navigate to={getClassroomContestDashboardPath(classroomId, contestId)} replace />;
  if (!preview && contest.examStatus === "submitted" && !contest.allowMultipleJoins) {
    return <Navigate to={getExamReceiptPath(classroomId, contestId)} replace />;
  }

  const begin = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    if (preview) {
      const target = contest.cheatDetectionEnabled
        ? getExamPreviewPrecheckPath(classroomId, contestId)
        : getExamPreviewSolvePath(classroomId, contestId);
      navigate(target, { replace: true });
      return;
    }
    const answeringEntryPath = getContestTypeModule(contest.contestType).student.getAnsweringEntryPath(contestId, { ...contest, boundClassroomId: classroomId });
    const result = await enterExamUseCase({
      contestId, cheatDetectionEnabled: contest.cheatDetectionEnabled,
      answeringEntryPath, precheckPath: getClassroomContestPrecheckPath(classroomId, contestId),
    }, examSessionRepository);
    if (result.success && result.navigateTo) {
      navigate(result.navigateTo, { replace: true });
    } else {
      setShowTour(false);
      setError(result.error || t("error.startExamFailed"));
      pending.current = false;
      setBusy(false);
    }
  };

  if (showTour) return <ExamStartSequence title={contest.name} coding={contest.contestType === "coding"} minutes={contest.individualDurationMinutes} starting={busy} onStart={begin} />;

  return (
    <main className={styles.page}>
      <div className={styles.welcome}>
        <div className={styles.welcomeContent}>
          <ExamStepTitle title={t("precheck.welcome")} />
          <p>{contest.name}</p>
          <ExamPreferences inline />
          {error && <InlineNotification kind="error" title={error} hideCloseButton />}
          <Button renderIcon={ArrowRight} disabled={busy} onClick={() => contest.cheatDetectionEnabled ? void begin() : setShowTour(true)}>
            {t(contest.cheatDetectionEnabled ? "precheck.prepare" : "precheck.begin")}
          </Button>
          <div className={styles.attribution}><BrandLockup size={16} /></div>
        </div>
      </div>
    </main>
  );
}
