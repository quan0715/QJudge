import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { useEffect, useState } from "react";
import { useInterval } from "@/shared/hooks/useInterval";
import { TextLink } from "@/shared/ui/kit";
import { canRejoinExam } from "../../components/studentDashboard/studentDashboardState";
import { isContestParticipant } from "../../domain/contestRuntimePolicy";
import { Button } from "@carbon/react";
import { ArrowRight, CheckmarkFilled, Reset } from "@carbon/icons-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BrandLockup } from "@/shared/brand/BrandLockup";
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
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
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
    if (preview && isFullscreen()) {
      void exitFullscreen().catch(() => {});
    }
  }, [preview]);

  if (loading) return <PageLoading fullScreen />;
  if (preview && !contest) return <Navigate to={preparePath} replace />;
  if (!preview && (contest?.individualDurationMinutes || contest?.examStatus !== "submitted")) return <Navigate to={overview} replace />;

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <aside className={styles.summary}>
          <ExamStepTitle title={t("precheck.complete")} />
          <BrandLockup size={16} />
        </aside>
        <section className={styles.panel}>
          <header className={styles.toolbar}><ExamPreferences /></header>
          <div className={styles.receiptBody}>
            <div className={styles.receipt}>
              <CheckmarkFilled size={32} aria-hidden="true" />
              <h2>{preview ? t("rehearsal.done") : t("precheck.received")}</h2>
              <p>{contest?.name}</p>
              {rejoin && classroomId && contestId && (
                <TextLink icon={<ArrowRight aria-hidden="true" />} onClick={() => navigate(getExamWelcomePath(classroomId, contestId))}>
                  {t("studentDashboard.actions.rejoin", "重新加入")}
                </TextLink>
              )}
              {preview ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                  {rehearsal && contest?.attendanceCheckEnabled && !contest.attendanceProctorOnly && rehearsal.attendance !== "check_out" && (
                    <Button renderIcon={ArrowRight} onClick={() => navigate(rehearsal.home + "/attendance/scan?purpose=check_out")}>
                      {t("studentDashboard.attendance.checkOut", "前往簽退")}
                    </Button>
                  )}
                  <Button kind="tertiary" renderIcon={ArrowRight} onClick={() => navigate(preparePath, { replace: true })}>
                    {t("examWorkspace.prepare.backToPrepare", "返回準備頁")}
                  </Button>
                  {classroomId && contestId && (
                    <Button
                      kind="ghost"
                      renderIcon={Reset}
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
                <Button renderIcon={ArrowRight} onClick={() => navigate(overview + "/attendance/scan?purpose=check_out")}>
                  {t("studentDashboard.attendance.checkOut", "前往簽退")}
                </Button>
              ) : (
                <Button kind="tertiary" renderIcon={ArrowRight} onClick={() => navigate(overview, { replace: true })}>
                  {t("precheck.overviewLink")}
                </Button>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
