import { Button } from "@carbon/react";
import { ArrowRight, CheckmarkFilled } from "@carbon/icons-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useContest } from "../../contexts/ContestContext";
import { getClassroomContestDashboardPath } from "../../domain/contestRoutePolicy";
import { getClassroomBackPath } from "../../domain/contestAdminPaths";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

export default function ExamReceiptScreen() {
  const { t } = useTranslation("contest");
  const { classroomId, contestId } = useParams();
  const { contest, loading } = useContest();
  const navigate = useNavigate();
  const overview = classroomId && contestId ? getClassroomContestDashboardPath(classroomId, contestId) : getClassroomBackPath(classroomId);
  if (loading) return <PageLoading fullScreen />;
  if (contest?.examStatus !== "submitted") return <Navigate to={overview} replace />;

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
              <p>{contest.name}</p>
              <Button kind="tertiary" renderIcon={ArrowRight} onClick={() => navigate(overview, { replace: true })}>
                {t("precheck.overviewLink")}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
