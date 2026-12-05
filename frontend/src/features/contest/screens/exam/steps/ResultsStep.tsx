import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { exportContestResults } from "@/infrastructure/api/repositories/contestExports.repository";
import { ConfirmDialog } from "@/shared/ui/kit";
import { formatDate } from "@/shared/utils/format";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { isAwaitingStaff } from "../../../domain/gradeAppeals";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { parseResultsView, questionAnchor, type ResultsView } from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { ResultsHeat } from "./results/ResultsHeat";
import { codingStudentSearch, paperCellSearch, paperStudentSearch } from "./results/resultsNavigation";
import { ResultsOverview } from "./results/ResultsOverview";
import { ResultsRoster } from "./results/ResultsRoster";
import { ResultsSummary } from "./results/ResultsSummary";
import styles from "./results/Results.module.scss";

const HIGHLIGHT_MS = 1500;
const VIEWS: ResultsView[] = ["overview", "table", "heat"];
const LEGACY_VIEW_KEYS = ["view", "tab", "grading_view"];
const VIEW_LABELS: Record<ResultsView, string> = {
  overview: "examWorkspace.results.viewOverview",
  table: "examWorkspace.results.viewTable",
  heat: "examWorkspace.results.viewHeat",
};

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { refreshAllAdminData } = useContestAdmin();
  const { classroomId } = useParams();
  const navigate = useNavigate();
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

  const openStudent = (studentId: string) =>
    openGrading(isPaper ? paperStudentSearch(studentId, data.questions, data.cells) : codingStudentSearch(studentId));
  const summary = dashboard.data?.summary;
  return <div className={styles.page}>
    <div className={styles.side}>
      <ResultsSummary
        kindLabel={t("examWorkspace.types." + contest.contestType)}
        name={contest.name}
        schedule={[contest.startTime, contest.endTime].filter(Boolean).map((date) => formatDate(date, { includeSeconds: false })).join(" – ")}
        published={published}
        average={summary && totals.length ? summary.averageScore : null}
        median={summary && totals.length ? summary.medianScore : null}
        maxTotal={summary?.maxTotalScore ?? 0}
        totals={totals}
        participantCount={dashboard.data?.contest.participantCount ?? data.students.length}
        bands={dashboard.data?.scoreDistribution ?? []}
        questions={data.questions}
        busy={busy}
        error={error}
        onTogglePublish={() => setConfirming(true)}
        onExport={() => void act(true)}
        appeals={isPaper && classroomId
          ? { pending: appeals.filter(isAwaitingStaff).length, href: examStepPath(classroomId, contestId, "grade") }
          : undefined}
        onJump={jump}
      />
    </div>
    <section className={styles.panel}>
      <header className={styles.panelHead}>
        <h2>{t(VIEW_LABELS[view])}</h2>
        <div className={styles.modes} role="group" aria-label={t("examWorkspace.results.views")}>
          {VIEWS.map((item) => (
            <button key={item} type="button" aria-pressed={item === view} onClick={() => showView(item)}>{t(VIEW_LABELS[item])}</button>
          ))}
        </div>
      </header>
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {loading ? <div className={styles.loading} aria-busy="true" />
        : view === "overview" ? <ResultsOverview questions={data.questions} focus={highlight} />
        : view === "heat"
          ? <ResultsHeat data={data} ranked={!isPaper} onJump={jump} onOpenStudent={openStudent}
              onOpenCell={isPaper ? (questionId, studentId) => openGrading(paperCellSearch(questionId, studentId)) : undefined} />
        : <ResultsRoster data={data} ranked={!isPaper} appeals={isPaper ? appeals : undefined}
            maxTotal={summary?.maxTotalScore} onOpenStudent={openStudent} />}
    </section>
    <ConfirmDialog open={confirming} title={toggleLabel} body={t(published ? "examWorkspace.results.retractBody" : "examWorkspace.results.releaseBody")}
      confirmLabel={toggleLabel} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
