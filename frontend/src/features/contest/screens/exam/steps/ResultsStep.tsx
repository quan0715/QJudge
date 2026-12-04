import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { getContestStandings } from "@/infrastructure/api/repositories/contest.repository";
import { exportContestResults } from "@/infrastructure/api/repositories/contestExports.repository";
import { ConfirmDialog } from "@/shared/ui/kit";
import { formatDate } from "@/shared/utils/format";
import GradeAppealsPanel from "../../../components/GradeAppealsPanel";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import type { AdminPanelProps } from "../../../modules/types";
import AdminStandingsScreen from "../../admin/panels/AdminStandingsScreen";
import { useGradingData } from "../../settings/grading";
import GradingMatrixViewScreen from "../../settings/grading/GradingMatrixViewScreen";
import { buildCodingResults } from "./results/codingResults";
import { buildPaperResults } from "./results/paperResults";
import { questionAnchor, type ResultsData } from "./results/resultsModel";
import { ResultsOverview } from "./results/ResultsOverview";
import { ResultsSummary } from "./results/ResultsSummary";
import styles from "./results/Results.module.scss";

const EMPTY: ResultsData = { questions: [], students: [], cells: new Map() };
const HIGHLIGHT_MS = 1500;

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { participants, refreshAllAdminData } = useContestAdmin();
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const [version, setVersion] = useState(0);
  const dashboard = useContestResultDashboard(contest, version);
  const isPaper = contest?.contestType === "paper_exam";
  const grading = useGradingData({ participantsOverride: participants, refetchOnParticipantsChange: false });
  const standings = useQuery({
    queryKey: ["contestStandings", contest?.id, contest?.currentUserRole],
    queryFn: () => getContestStandings(contest!.id),
    enabled: Boolean(contest?.id) && !isPaper,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const labels = useMemo(() => ({
    unanswered: t("examWorkspace.results.unanswered"),
    other: t("examWorkspace.results.other"),
    full: t("examWorkspace.results.full"),
    partial: t("examWorkspace.results.partial"),
    zero: t("examWorkspace.results.zero"),
    ungraded: t("examWorkspace.results.ungraded"),
    pending: t("examWorkspace.results.pending"),
    notSubmitted: t("examWorkspace.results.notSubmitted"),
  }), [t]);
  const { questionProgress, students, answersByQuestion } = grading;
  const data = useMemo(() => {
    if (isPaper) return buildPaperResults({ questionProgress, students, answersByQuestion }, labels);
    return standings.data ? buildCodingResults(standings.data, labels) : EMPTY;
  }, [isPaper, questionProgress, students, answersByQuestion, standings.data, labels]);
  const totals = useMemo(() => data.students.flatMap((student) => (student.total === null ? [] : [student.total])), [data]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  if (!contest) return null;
  const published = contest.resultsPublished;
  const toggleLabel = t(published ? "examWorkspace.results.retract" : "examWorkspace.results.release");
  const loading = isPaper ? grading.loading : standings.isLoading;
  const loadError = (isPaper ? null : standings.error instanceof Error ? standings.error.message : null) ?? dashboard.error;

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

  function jump(questionId: string) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of ["view", "tab", "grading_view"]) next.delete(key);
      return next;
    }, { replace: true });
    setHighlightId(questionId);
    window.requestAnimationFrame(() => {
      document.getElementById(questionAnchor(questionId))?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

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
        onJump={jump}
      />
    </div>
    <section className={styles.panel}>
      <header className={styles.panelHead}>
        <h2>{t("examWorkspace.results.viewOverview")}</h2>
      </header>
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {loading ? <div className={styles.loading} aria-busy="true" /> : <ResultsOverview questions={data.questions} highlightId={highlightId} />}
      {isPaper ? <div className={styles.legacy}>
        <GradingMatrixViewScreen fit="content" questionProgress={questionProgress} students={students} answersByQuestion={answersByQuestion}
          onSelectCell={(question, student) => {
            if (classroomId) navigate({ pathname: examStepPath(classroomId, contestId, "grade"),
              search: new URLSearchParams({ grading_mode: "manual", grading_question: question, grading_student: student }).toString() });
          }} />
        <GradeAppealsPanel contestId={contestId} refreshKey={version} />
      </div> : <div className={styles.legacy}><AdminStandingsScreen embedded contestId={contestId} contest={contest} /></div>}
    </section>
    <ConfirmDialog open={confirming} title={toggleLabel} body={t(published ? "examWorkspace.results.retractBody" : "examWorkspace.results.releaseBody")}
      confirmLabel={toggleLabel} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
