import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { useEffect, useState } from "react";
import { useInterval } from "@/shared/hooks/useInterval";
import { canRejoinExam } from "../../components/studentDashboard/studentDashboardState";
import { isContestParticipant } from "../../domain/contestRuntimePolicy";
import { EntryCover, Button, ArrowRight, TextLink } from "@popcornt/ui";

import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageLoading } from "@/shared/ui/PageLoading";
import { exitFullscreen, isFullscreen } from "@/infrastructure/browser/fullscreen";
import { useContest } from "../../contexts/ContestContext";
import {
  getClassroomContestDashboardPath,
  getExamPreviewPath,
  getExamWelcomePath,
} from "../../domain/contestRoutePolicy";
import { getClassroomBackPath } from "../../domain/contestAdminPaths";
import { ExamFeedback } from "./ExamFeedback";
import { EntryAttribution, ExamEntry } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

export default function ExamReceiptScreen({ preview = false }: { preview?: boolean } = {}) {
  const { t } = useTranslation("contest");
  const { classroomId, contestId } = useParams();
  const { contest, loading } = useContest();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now);
  const rejoin = !preview && contest && !contest.individualDurationMinutes &&
    isContestParticipant(contest) && canRejoinExam(contest, now);
  useInterval(() => setNow(Date.now()), rejoin ? 1000 : null);
  const rehearsal = useExamRehearsal();
  const overview = classroomId && contestId
    ? (preview ? getExamPreviewPath : getClassroomContestDashboardPath)(classroomId, contestId)
    : getClassroomBackPath(classroomId);
  const canCheckOut = !contest?.attendanceProctorOnly && (preview
    ? rehearsal && contest?.attendanceCheckEnabled && rehearsal.attendance !== "check_out"
    : contest?.attendanceStatus?.canCheckOut);

  useEffect(() => {
    if ((preview || contest?.examStatus === "submitted") && isFullscreen()) {
      void exitFullscreen().catch(() => {});
    }
  }, [preview, contest?.examStatus]);

  if (loading) return <PageLoading fullScreen />;
  if (preview && !contest) return <Navigate to={overview} replace />;
  if (!preview && contest?.examStatus !== "submitted") return <Navigate to={overview} replace />;

  return (
    <ExamEntry>
      <EntryCover
        eyebrow={contest?.name}
        title={t("precheck.received")}
        footer={<EntryAttribution />}
        action={
          <div className={styles.outcome}>
            {contestId && <ExamFeedback key={contestId} contestId={contestId} preview={preview} />}
            <div className={styles.receipt}>
              {rejoin && classroomId && contestId && (
                <TextLink icon={<ArrowRight aria-hidden="true" />} onClick={() => navigate(getExamWelcomePath(classroomId, contestId))}>
                  {t("studentDashboard.actions.rejoin", "重新加入")}
                </TextLink>
              )}
              {canCheckOut ? (
                <Button size="lg" icon={<ArrowRight />} iconPosition="after" onClick={() => navigate(overview + "/attendance/scan?purpose=check_out")}>
                  {t("studentDashboard.attendance.checkOut", "前往簽退")}
                </Button>
              ) : (
                <TextLink className={styles.returnLink} icon={<ArrowRight aria-hidden="true" />} onClick={() => {
                  rehearsal?.recordAttendance(null);
                  navigate(overview, { replace: true });
                }}>
                  {t("precheck.overviewLink")}
                </TextLink>
              )}
            </div>
          </div>
        }
      />
    </ExamEntry>
  );
}
