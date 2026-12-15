import { useRef, useState } from "react";
import { EntryCover, Button, ArrowRight, SubjectIcon } from "@popcornt/ui";
import { resolveEntityIcon } from "@/shared/ui/avatar/entityIcons";
import { Notice } from "@/shared/ui/kit";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useContest } from "../../contexts/ContestContext";
import { formatEntryTime } from "../../domain/examOverview";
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
import { EntryAttribution, ExamEntry, EntryPreferences } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";
import { ExamStartSequence } from "./ExamStartSequence";


export default function ExamWelcomeScreen({ preview = false }: { preview?: boolean } = {}) {
  const { t, i18n } = useTranslation("contest");
  const { contest, loading } = useContest();
  const { classroomId, contestId } = useParams();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  if (loading) return <PageLoading fullScreen />;
  if (!classroomId || !contestId) return <Navigate to={getClassroomBackPath(classroomId)} replace />;
  if (!contest) return <Navigate to={getClassroomContestDashboardPath(classroomId, contestId)} replace />;
  if (!preview && contest.examStatus === "submitted" && !contest.allowMultipleJoins) {
    return <Navigate to={getExamReceiptPath(classroomId, contestId)} replace />;
  }

  const classroom = contest.boundClassroomName;
  const glyph = classroom && resolveEntityIcon(contest.boundClassroomIcon, classroom);
  const answerTime = formatEntryTime(contest, i18n.language, t("studentWorkspace.overview.info.minutes"));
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
      setPreparing(false);
      setError(result.error || t("error.startExamFailed"));
      pending.current = false;
      setBusy(false);
    }
  };

  if (preparing) return <ExamStartSequence title={contest.name} coding={contest.contestType === "coding"} onStart={begin} />;

  return (
    <ExamEntry>
      <EntryCover
        title={contest.name}
        eyebrow={glyph && (
          <span className={styles.welcomeClassroom}>
            <SubjectIcon name={glyph} size={24} data-glyph={glyph} />
            {classroom}
          </span>
        )}
        details={
          <>
            <span>{t(contest.contestType === "coding" ? "dashboard.codingExam" : "dashboard.writtenExam")}</span>
            {answerTime && <span>{t("dashboard.answerTime")} {answerTime}</span>}
          </>
        }
        preferences={<EntryPreferences />}
        action={<div className={styles.welcomeAction}>
          {error && <Notice tone="danger" title={error} />}
          <Button kind="primary" size="lg" icon={<ArrowRight />} iconPosition="after" disabled={busy}
            onClick={() => contest.cheatDetectionEnabled ? void begin() : setPreparing(true)}>
            {t(contest.cheatDetectionEnabled ? "precheck.prepare" : "precheck.begin")}
          </Button>
        </div>}
        footer={<EntryAttribution />}
      />
    </ExamEntry>
  );
}
