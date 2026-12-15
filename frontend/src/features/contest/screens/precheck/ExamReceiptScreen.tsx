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
  getClassroomContestAdminPath,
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
    ? getClassroomContestDashboardPath(classroomId, contestId)
    : getClassroomBackPath(classroomId);
  const preparePath = classroomId && contestId
    ? `${getClassroomContestAdminPath(classroomId, contestId)}/publish`
    : overview;

  useEffect(() => {
    if ((preview || contest?.examStatus === "submitted") && isFullscreen()) {
      void exitFullscreen().catch(() => {});
    }
  }, [preview, contest?.examStatus]);

  if (loading) return <PageLoading fullScreen />;
  if (preview && !contest) return <Navigate to={preparePath} replace />;
  if (!preview && contest?.examStatus !== "submitted") return <Navigate to={overview} replace />;

  return (
    <ExamEntry>
      <EntryCover
        eyebrow={contest?.name}
        title={preview ? t("rehearsal.done") : t("precheck.received")}
        footer={<EntryAttribution />}
        action={
          <div className={preview ? undefined : styles.outcome}>
            {!preview && contestId && <ExamFeedback key={contestId} contestId={contestId} />}
            <div className={styles.receipt}>
              {rejoin && classroomId && contestId && (
                <TextLink icon={<ArrowRight aria-hidden="true" />} onClick={() => navigate(getExamWelcomePath(classroomId, contestId))}>
                  {t("studentDashboard.actions.rejoin", "重新加入")}
                </TextLink>
              )}
              {preview ? (
                <div className={styles.receipt}>
                  {rehearsal && contest?.attendanceCheckEnabled && !contest.attendanceProctorOnly && rehearsal.attendance !== "check_out" && (
                    <Button size="lg" icon={<ArrowRight />} iconPosition="after" onClick={() => navigate(rehearsal.home + "/attendance/scan?purpose=check_out")}>
                      {t("studentDashboard.attendance.checkOut", "前往簽退")}
                    </Button>
                  )}
                  <Button size="lg" kind="primary" icon={<ArrowRight />} iconPosition="after" onClick={() => navigate(preparePath, { replace: true })}>
                    {t("examWorkspace.prepare.backToPrepare", "返回準備頁")}
                  </Button>
                  {classroomId && contestId && (
                    <Button
                      size="lg" kind="ghost"
                      onClick={() => {
                        rehearsal?.recordAttendance(null);
                        navigate(getExamPreviewPath(classroomId, contestId), { replace: true });
                      }}
                    >
                      {t("examWorkspace.prepare.replayPreview", "重新體驗流程")}
                    </Button>
                  )}
                </div>
              ) : contest?.attendanceStatus?.canCheckOut && !contest.attendanceProctorOnly ? (
                <Button size="lg" icon={<ArrowRight />} iconPosition="after" onClick={() => navigate(overview + "/attendance/scan?purpose=check_out")}>
                  {t("studentDashboard.attendance.checkOut", "前往簽退")}
                </Button>
              ) : (
                <TextLink className={styles.returnLink} icon={<ArrowRight aria-hidden="true" />} onClick={() => navigate(overview, { replace: true })}>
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
