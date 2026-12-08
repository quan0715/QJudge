import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { ConfirmDialog, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScore, formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../../domain/gradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { useOpenStudent } from "../ExamWorkspaceSlots";
import { parseResultsView, questionAnchor, type ResultsView } from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { ResultsHeat } from "./results/ResultsHeat";
import { paperCellSearch } from "./results/resultsNavigation";
import { ResultsOverview } from "./results/ResultsOverview";
import { ScoreBands } from "./results/ScoreBands";
import styles from "./results/Results.module.scss";

const HIGHLIGHT_MS = 1500;
const DASH = "—";
const VIEWS: ResultsView[] = ["overview", "heat"];
const LEGACY_VIEW_KEYS = ["view", "tab", "grading_view"];
const VIEW_LABELS: Record<ResultsView, string> = {
  overview: "examWorkspace.results.viewOverview",
  heat: "examWorkspace.results.viewHeat",
};

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { refreshAllAdminData } = useContestAdmin();
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const showStudent = useOpenStudent();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = parseResultsView(searchParams);
  const [version, setVersion] = useState(0);
  const dashboard = useContestResultDashboard(contest, version);
  const { data, totals, isPaper, loading, error: dataError } = useResultsData(contest);
  const { appeals } = useGradeAppeals(contestId, isPaper, version);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [highlight, setHighlight] = useState<{ id: string } | null>(null);

  // Scroll once the overview is on screen; picking the same question again restarts the highlight.
  useEffect(() => {
    if (!highlight || view !== "overview") return;
    document.getElementById(questionAnchor(highlight.id))?.scrollIntoView({ block: "start", behavior: "smooth" });
    const timer = window.setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlight, view]);

  if (!contest) return null;
  const published = contest.resultsPublished;
  const toggleLabel = t(published ? "examWorkspace.results.retract" : "examWorkspace.results.release");
  const loadError = dataError ?? dashboard.error;

  async function act() {
    if (busy) return;
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      await updateContest(contestId, { resultsPublished: !published });
      await Promise.all([refreshContest(), refreshAllAdminData()]);
      setVersion((previous) => previous + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("examWorkspace.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  function showView(next: ResultsView) {
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      for (const key of LEGACY_VIEW_KEYS) params.delete(key);
      if (next !== "overview") params.set("view", next);
      return params;
    }, { replace: true });
  }

  function openGrading(search: string) {
    if (classroomId) navigate({ pathname: examStepPath(classroomId, contestId, "grade"), search });
  }

  function jump(questionId: string) {
    showView("overview");
    setHighlight({ id: questionId });
  }

  const openStudent = (studentId: string) => showStudent?.(studentId, data.students.map((student) => student.id));
  const summary = dashboard.data?.summary;
  const maxTotal = summary?.maxTotalScore ?? 0;
  const average = summary && totals.length ? summary.averageScore : null;
  const appealing = new Set(appeals.filter(isOpenAppeal).map((appeal) => String(appeal.student_id)));
  return <div className={styles.page}>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.grid}>
      <section aria-label={t("examWorkspace.results.distribution")} className={styles.cell}>
        <h2 className={styles.label}>{t("examWorkspace.results.distribution")}</h2>
        <ScoreBands bands={dashboard.data?.scoreDistribution ?? []} average={average} maxTotal={maxTotal} />
      </section>
      {/* The lead block, in the results entry's colours: the class average, and releasing the results as its one action. */}
      <section aria-label={t("examWorkspace.results.heroTitle")} className={styles.hero} data-entry="results">
        <div className={styles.heroBody}>
          <div className={styles.heroTop}>
            <h2 className={styles.heroLabel}>
              <span className={styles.heroStatus}>{t(published ? "examWorkspace.results.statusPublished" : "examWorkspace.results.statusUnpublished")}</span>
            </h2>
            <svg viewBox="0 0 64 48" className={styles.heroArt} aria-hidden="true">
              <rect x="6" y="6" width="40" height="36" className={styles.heroPaper} />
              <path d="M14 34 V26 M22 34 V18 M30 34 V22 M38 34 V12" />
              <circle cx="50" cy="34" r="8" className={styles.heroAccent} />
              <path d="M46.5 34 L49 36.5 L54 31.5" />
            </svg>
          </div>
          <div>
            <p className={styles.heroCaption}>{t("examWorkspace.results.average")}</p>
            <p className={styles.heroFigure}>
              {dashboard.loading ? (
                <SkeletonLine size="xl" width={96} />
              ) : (
                <>
                  {average === null ? DASH : formatScore(average)}
                  {maxTotal > 0 && <span className={styles.heroSuffix}>{"/ " + formatScoreCompact(maxTotal)}</span>}
                </>
              )}
            </p>
            <p className={styles.heroCaption}>{t("examWorkspace.results.withTotals", { count: totals.length })}</p>
          </div>
        </div>
        <button type="button" className={styles.heroAction} data-emphasis={published ? undefined : "primary"} disabled={busy} onClick={() => setConfirming(true)}>
          <span>{toggleLabel}</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>
    <section className={styles.panel}>
      <header className={styles.panelHead}>
        <div className={styles.modes} role="group" aria-label={t("examWorkspace.results.views")}>
          {VIEWS.map((item) => (
            <button key={item} type="button" aria-pressed={item === view} onClick={() => showView(item)}>{t(VIEW_LABELS[item])}</button>
          ))}
        </div>
      </header>
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {loading ? (
        <div className={styles.loading} aria-busy="true" aria-label={t("common:message.loading", "載入中")}>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className={styles.loadingRow}>
              <SkeletonLine size="xs" width={24} />
              <SkeletonLine size="sm" width={index % 2 === 0 ? "46%" : "58%"} />
              <SkeletonLine size="xs" width={52} />
              <SkeletonBlock width="100%" height={6} shape="pill" />
              <SkeletonLine size="sm" width={36} />
            </div>
          ))}
        </div>
      ) : view === "overview" ? <ResultsOverview questions={data.questions} focus={highlight} />
        : <ResultsHeat data={data} ranked={!isPaper} appealing={appealing} onJump={jump} onOpenStudent={openStudent} selected={searchParams.get("student")}
            onOpenCell={isPaper ? (questionId, studentId) => openGrading(paperCellSearch(questionId, studentId)) : undefined} />}
    </section>
    </div>
    <ConfirmDialog open={confirming} title={toggleLabel} body={t(published ? "examWorkspace.results.retractBody" : "examWorkspace.results.releaseBody")}
      confirmLabel={toggleLabel} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
