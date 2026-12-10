import { useEffect } from "react";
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
} from "../../domain/contestRoutePolicy";
import { getClassroomBackPath } from "../../domain/contestAdminPaths";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";
import { isInExamPreviewFrame } from "../../components/preview/previewFrame";

export default function ExamReceiptScreen({ preview = false }: { preview?: boolean } = {}) {
  const { t } = useTranslation("contest");
  const { classroomId, contestId } = useParams();
  const { contest, loading } = useContest();
  const navigate = useNavigate();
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
  if (!preview && contest?.examStatus !== "submitted") return <Navigate to={overview} replace />;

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
              <h2>{t("precheck.received")}</h2>
              <p>{contest?.name}</p>
              {preview ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                  {!isInExamPreviewFrame() && (
                    <Button kind="tertiary" renderIcon={ArrowRight} onClick={() => navigate(preparePath, { replace: true })}>
                      {t("examWorkspace.prepare.backToPrepare", "返回準備頁")}
                    </Button>
                  )}
                  {classroomId && contestId && (
                    <Button
                      kind="ghost"
                      renderIcon={Reset}
                      onClick={() => navigate(getExamPreviewPath(classroomId, contestId), { replace: true })}
                    >
                      {t("examWorkspace.prepare.replayPreview", "重新體驗流程")}
                    </Button>
                  )}
                </div>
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
