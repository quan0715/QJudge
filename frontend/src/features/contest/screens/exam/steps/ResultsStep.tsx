import { useInterval } from "@/shared/hooks/useInterval";
import { ChartRadar } from "@popcornt/ui";
import { lazy, Suspense, useMemo, useState } from "react";
import { DomainResults } from "./results/DomainResults";
import { ChartColumn, UserMultiple } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { Button as KitButton, ConfirmDialog, StatusIndicator, ToolbarDivider } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../../domain/gradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { formatExamTime } from "../../../utils/examWorkspaceFormat";
import { ExamHeaderActions, useExamNow, useOpenStudent } from "../ExamWorkspaceSlots";
import {
  OUTCOMES, cellKey, columnMembers, composition, gradeBand, parseResultsState, sortStudents,
  type Outcome, type ResultsData, type ResultsPerspective,
} from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { TeacherStandings } from "./TeacherStandings";
import { ResultsHeat } from "./results/ResultsHeat";
import { ResultsHero, type HeroView } from "./results/ResultsHero";
import { StatusMenu } from "./results/StatusMenu";
import { UnitStack, type StackItem } from "./results/UnitStack";
import { QuestionBars, type BarItem } from "./results/QuestionBars";
import { QuestionTiles } from "./results/QuestionTiles";
import { QuestionDetail } from "./results/QuestionDetail";
import { StudentList, StudentListSkeleton } from "./results/StudentList";
import { GRADE_LEGEND } from "./results/resultsView";
import { paperCellSearch } from "./results/resultsNavigation";
import { resultsPage } from "./results/resultsPage";
import styles from "./results/Results.module.scss";

const DASH = "—";

// The grading surfaces load only when opened; the overview never needs them.
const ContestWorkbenchScreen = lazy(() => import("../../settings/ContestWorkbenchScreen"));
const ContestSubmissionListScreen = lazy(() => import("../../ContestSubmissionListScreen"));

const VIEW_ICONS = { students: UserMultiple, questions: ChartColumn, domains: ChartRadar } as const;
const VIEW_LABELS = {
  domains: "domains.distribution",
  students: "examWorkspace.results.studentsDashboard",
  questions: "examWorkspace.results.questionsDashboard",
} as const;
/** Where the exam stands on the clock: the results fill in only once it is over. */
type ExamPhase = "before" | "during" | "after";
/** Old keys that once chose the view or layout; any write drops them. */
const LEGACY_KEYS = ["tab", "grading_view", "mode", "layout"];
const TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const percent = (rate: number) => Math.round(rate * 100);
/** Student columns are 5% of the full score wide. */
const STUDENT_STEP = 0.05;

type HeroModel = Omit<Parameters<typeof ResultsHero>[0], "loading" | "chart" | "views" | "viewsLabel"> & { chartTitle: string; items: StackItem[]; bars: BarItem[];
  step: number;
  ticks: { rate: number; label: string }[]; average: { rate: number; label: string } | null;
};

/** The lead is the class average; the chart beside it follows the view. While hand-graded answers wait, the questions say how many. */
function useHero(view: ResultsPerspective, data: ResultsData, maxTotal: number, summary: { averageScore: number; medianScore: number } | undefined,
  pending: number): HeroModel {
  const { t } = useTranslation("contest");
  return useMemo(() => {
    const scored = data.students.filter((student) => student.total !== null);
    const totals = scored.map((student) => student.total as number);
    const average = summary && totals.length ? summary.averageScore : null;
    const lead = {
      kicker: t("examWorkspace.results.classAverage"),
      value: average, suffix: "/ " + formatScoreCompact(maxTotal),
      stats: [
        { label: t("examWorkspace.results.median"), value: summary && totals.length ? formatScoreCompact(summary.medianScore) : DASH },
        { label: t("examWorkspace.results.highest"), value: totals.length ? formatScoreCompact(Math.max(...totals)) : DASH },
        { label: t("examWorkspace.results.lowest"), value: totals.length ? formatScoreCompact(Math.min(...totals)) : DASH },
      ],
    };
    if (view === "domains") {
      return {
        ...lead, chartTitle: t("domains.classChart"),
        legend: GRADE_LEGEND.map(([grade, key]) => ({ grade, label: t(key) })),
        items: [], bars: [], ticks: [], average: null, step: 0,
      };
    }
    if (view === "students") {
      return {
        ...lead,
        chartTitle: t("examWorkspace.results.totalDistribution"),
        // Each band carries its head count, so the split of the class reads without pointing at anything.
        legend: GRADE_LEGEND.map(([grade, key]) => ({
          grade, label: t(key),
          count: (maxTotal > 0 ? totals.filter((total) => gradeBand(total / maxTotal) === grade).length : 0) + " " + t("examWorkspace.results.peopleUnit"),
        })),
        items: maxTotal > 0 ? scored.map((student) => ({
          id: student.id, rate: (student.total as number) / maxTotal, title: student.name + " · " + formatScoreCompact(student.total),
        })) : [],
        bars: [],
        step: STUDENT_STEP,
        ticks: TICKS.map((rate) => ({ rate, label: formatScoreCompact(rate * maxTotal) })),
        average: average !== null && maxTotal > 0
          ? { rate: average / maxTotal, label: t("examWorkspace.results.averagePin", { value: formatScoreCompact(average) }),
            note: t("examWorkspace.results.averageSplit", { above: totals.filter((total) => total >= average).length,
              below: totals.filter((total) => total < average).length }) } : null,
      };
    }
    return {
      ...lead,
      // What is left to grade leads the figures beside the average, which is not final until it is done.
      stats: pending > 0 ? [{ label: t("examWorkspace.results.leftToGrade"), value: String(pending) }, ...lead.stats.slice(0, 2)] : lead.stats,
      chartTitle: t("examWorkspace.results.questionOutcomes"),
      legend: OUTCOMES.map((outcome) => ({ outcome, label: t("examWorkspace.results.outcome." + outcome) })),
      items: [],
      // Paper order, so a column sits where the teacher expects the question.
      bars: data.questions.filter((question) => question.counted).map((question) => {
        const counts = composition(question, data);
        const parts = OUTCOMES.filter((outcome) => counts[outcome] > 0)
          .map((outcome) => t("examWorkspace.results.outcome." + outcome) + " " + counts[outcome]);
        return { id: question.id, label: question.label, counts, title: [question.label, ...parts].join(" · ") };
      }),
      step: 0.1,
      ticks: TICKS.map((rate) => ({ rate, label: percent(rate) + "%" })),
      average: null,
    };
  }, [view, data, maxTotal, summary, pending, t]);
}

/** Results hold every score: the overview and table, and the grading workbench (paper) or submission list (coding). */
export default function ResultsStep(props: AdminPanelProps) {
  const [searchParams] = useSearchParams();
  if (!props.contest) return null;
  const page = resultsPage(searchParams, props.contest.contestType);
  if (page === "work") return <Suspense fallback={null}><ContestWorkbenchScreen {...props} workspaceMode="grade" /></Suspense>;
  if (page === "submissions") {
    return <div className={styles.page}>
      <section className={styles.lower}><Suspense fallback={<StudentListSkeleton />}><ContestSubmissionListScreen /></Suspense></section>
    </div>;
  }
  return <ResultsBoard {...props} />;
}

function ResultsBoard({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { participants, refreshAdminData } = useContestAdmin();
  const showStudent = useOpenStudent();
  const now = useExamNow();
  const [searchParams, setSearchParams] = useSearchParams();
  const [version, setVersion] = useState(0);
  const dashboard = useContestResultDashboard(contest?.id, version + Number(!!contest?.automaticResults && !!contest?.resultsPublished));
  const { data, isPaper, standings, loading, error: dataError } = useResultsData(contest);
  const { appeals } = useGradeAppeals(contestId, isPaper, version);
  const phase: ExamPhase = !contest || contest.status === "draft" || now < Date.parse(contest.startTime) ? "before"
    : now < Date.parse(contest.endTime) ? "during" : "after";
  // Hand-graded answers still without a score; the questions view shows where they are, and opens first until release.
  const pending = useMemo(() => (isPaper && phase === "after"
    ? data.questions.reduce((sum, question) => sum + composition(question, data).pending, 0) : 0), [data, isPaper, phase]);
  const perspectives: ResultsPerspective[] = ["students", "questions", "domains"];
  const fallbackView: ResultsPerspective = pending > 0 && !contest?.resultsPublished ? "questions" : "students";
  const { page, view } = parseResultsState(searchParams, fallbackView);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  /** The score column picked in the student chart; the list below shows only its students. */
  const [column, setColumn] = useState<number | null>(null);
  /** Whether the teacher has switched dashboards yet: only a switch slides the chart and list in, from the side of the one left. */
  const [switched, setSwitched] = useState(false);
  const [previousIndex, setPreviousIndex] = useState(0);
  const slide = switched ? (perspectives.indexOf(view) < previousIndex ? "back" : "forward") : undefined;

  const { summary } = dashboard;
  const countedMax = data.questions.filter((question) => question.counted).reduce((sum, question) => sum + question.maxScore, 0);
  const maxTotal = summary?.maxTotalScore || countedMax;
  const hero = useHero(view, data, maxTotal, summary, pending);
  const members = useMemo(() => (column === null ? null : columnMembers(hero.items, STUDENT_STEP, column)), [column, hero.items]);
  const listed = useMemo(() => (members ? { ...data, students: data.students.filter((student) => members.has(student.id)) } : data), [data, members]);
  const order = useMemo(() => sortStudents(data.students).map((student) => student.id), [data.students]);
  const appealing = useMemo(() => new Set(appeals.filter(isOpenAppeal).map((appeal) => String(appeal.student_id))), [appeals]);

  const awaitingRelease = contest?.automaticResults && !contest.individualDurationMinutes &&
    !contest.resultsPublished && phase === "after";
  useInterval(() => {
    if (document.visibilityState === "visible") void refreshContest();
  }, awaitingRelease ? 10000 : null);

  if (!contest) return null;
  const published = contest.resultsPublished;
  const ended = phase === "after";
  const toggleLabel = t(published ? "examWorkspace.results.retract" : "examWorkspace.results.release");
  const codingTable = page === "table" && !isPaper;
  const loadError = codingTable ? null : dataError ?? dashboard.error;

  async function act() {
    if (busy) return;
    setConfirming(false);
    setBusy(true);
    setError("");
    try {
      await updateContest(contestId, { resultsPublished: !published });
      await Promise.all([refreshContest(), refreshAdminData()]);
      setVersion((previous) => previous + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("examWorkspace.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  function show(target: ResultsPerspective) {
    setSwitched(true);
    setPreviousIndex(perspectives.indexOf(view));
    setHighlight(null);
    setColumn(null);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      for (const key of LEGACY_KEYS) params.delete(key);
      params.delete("view");
      if (target !== fallbackView) params.set("view", target);
      return params;
    }, { replace: true });
  }

  // The workbench is a view of results, so opening it keeps the page and adds a step to history.
  function openGrading(search: string) {
    setSearchParams(new URLSearchParams(search));
  }
  const openQuestionGrading = (questionId: string) => openGrading(new URLSearchParams({ mode: "work", grading_question: questionId }).toString());

  const openStudent = (studentId: string, ids: string[] = order) => showStudent?.(studentId, ids);
  const openCell = isPaper ? (questionId: string, studentId: string) => openGrading(paperCellSearch(questionId, studentId)) : undefined;
  const selectedStudent = searchParams.get("student");
  const detailIndex = data.questions.findIndex((question) => question.id === openQuestion);
  const questionProps = { questions: data.questions, data, openId: openQuestion, highlight, onHover: setHighlight, onOpen: setOpenQuestion };
  const ranked = !isPaper && !contest.individualDurationMinutes;
  const studentProps = { data: listed, maxTotal, coding: ranked, appealing, selected: selectedStudent, highlight, onHover: setHighlight,
    onOpen: openStudent, onOpenCell: openCell };

  const views: HeroView[] = perspectives.map((item) => ({
    key: item, label: t(VIEW_LABELS[item]), icon: VIEW_ICONS[item],
    pressed: view === item, onSelect: () => show(item),
  }));

  // Empty figures say why: the exam has not begun, is still running, or ended with no one handing in.
  const answered = data.students.some((student) => data.questions.some((question) => data.cells.get(cellKey(question.id, student.id))?.answered));
  const note = loading ? undefined
    // The scores list only students who began, so whether anyone is enrolled is the roster's to say.
    : participants.length === 0 ? t("examWorkspace.results.emptyRoster")
    : phase === "before" ? t("examWorkspace.results.emptyBefore", { time: formatExamTime(contest.startTime) })
    : phase === "during" ? t("examWorkspace.results.emptyDuring")
    : !answered ? t("examWorkspace.results.emptyAfter")
    : undefined;

  const columnNote = (index: number, count: number) => t("examWorkspace.results.columnPeople", {
    from: formatScoreCompact(index * STUDENT_STEP * maxTotal),
    to: formatScoreCompact(Math.min(1, (index + 1) * STUDENT_STEP) * maxTotal), count,
  });

  // Keyed by the view, so the list below slides in with the chart when the dashboard switches.
  function lower() {
    return <div key={view} className={styles.slide} data-slide={slide}>
      {view === "students" ? <StudentList {...studentProps} filter={column === null ? undefined : (
        <div role="status" aria-label={t("examWorkspace.results.columnFilter")} className={styles.columnFilter}>
          <span>{columnNote(column, listed.students.length)}</span>
          <button type="button" onClick={() => setColumn(null)}>{tc("button.clear")}</button>
        </div>
      )} /> : <QuestionTiles {...questionProps} onGrade={pending > 0 ? openQuestionGrading : undefined} />}
    </div>;
  }

  return <div className={codingTable ? styles.standings : styles.page}>
    <ExamHeaderActions>
      <div className={styles.headerTools} data-flush-edge>
        {/* Releasing is the last step of the exam, so it is the page's one button; retracting is rare and waits behind the status.
            Nothing can be released until the exam is over, so before then the bar only says where the exam stands. */}
        {contest.automaticResults && (ended || published) ? (
          <StatusIndicator tone={awaitingRelease ? "accent" : "success"}>
            {contest.individualDurationMinutes ? t("classroom:exams.ended", "已結束")
              : published ? t("examWorkspace.results.statusPublished") : t("classroom:exams.judging", "評測中")}
          </StatusIndicator>
        ) : published ? (
          <StatusMenu label={t("examWorkspace.results.statusPublished")} actionLabel={toggleLabel} disabled={busy} onAction={() => setConfirming(true)}>
            <StatusIndicator tone="success">{t("examWorkspace.results.statusPublished")}</StatusIndicator>
          </StatusMenu>
        ) : !ended ? (
          <div className={styles.headerStatus} data-keep>
            <StatusIndicator tone={phase === "during" ? "accent" : "neutral"}>
              {t(phase === "during" ? "examWorkspace.results.statusRunning" : "examWorkspace.results.statusNotStarted")}
            </StatusIndicator>
          </div>
        ) : <>
          <div className={styles.headerStatus}>
            <StatusIndicator tone="neutral">{t("examWorkspace.results.statusUnpublished")}</StatusIndicator>
          </div>
          <ToolbarDivider />
          <div className={styles.headerPrimary}>
            <KitButton kind="primary" disabled={busy} onClick={() => setConfirming(true)}>{toggleLabel}</KitButton>
          </div>
        </>}
      </div>
    </ExamHeaderActions>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {loadError && <p className={styles.error} role="alert">{loadError}</p>}
    {codingTable ? (
      <TeacherStandings query={standings} ranked={ranked} onQuestion={setOpenQuestion} />
    ) : page === "table" ? (
      <section className={styles.lower} aria-busy={loading || undefined}>
        {loading ? <StudentListSkeleton /> : (
          <ResultsHeat data={data} appealing={appealing} selected={selectedStudent} final={ended}
            highlight={highlight} onHover={setHighlight} onOpenQuestion={setOpenQuestion}
            onOpenStudent={(studentId) => openStudent(studentId)} onOpenCell={openCell} />
        )}
      </section>
    ) : view === "domains" ? (
      <DomainResults slide={slide} contestId={contestId} data={data} views={views} loading={loading || dashboard.loading}
        hero={hero} note={note}
        maxTotal={maxTotal} coding={ranked} appealing={appealing} onQuestion={setOpenQuestion} />
    ) : <>
    <ResultsHero {...hero} note={note} viewsLabel={t("examWorkspace.results.views")} views={views} loading={loading || dashboard.loading} slide={slide}
      chart={<div data-results-list>
        {view === "students"
          ? <UnitStack items={hero.items} step={hero.step} ticks={hero.ticks} average={hero.average}
            label={hero.chartTitle} highlight={highlight} onHover={setHighlight} selectedColumn={column} onSelectColumn={setColumn}
            columnNote={columnNote} />
          : <QuestionBars items={hero.bars} label={hero.chartTitle} peopleUnit={t("examWorkspace.results.peopleUnit")}
            outcomeLabels={Object.fromEntries(OUTCOMES.map((outcome) => [outcome, t("examWorkspace.results.outcome." + outcome)])) as Record<Outcome, string>} highlight={highlight} onHover={setHighlight} onSelect={setOpenQuestion} />}
      </div>} />
    <section className={styles.lower} aria-busy={loading || undefined}>
      {loading ? <StudentListSkeleton /> : lower()}
    </section>
    </>}
    {detailIndex >= 0 && (
      <QuestionDetail question={data.questions[detailIndex]} previous={data.questions[detailIndex - 1]}
        next={data.questions[detailIndex + 1]} onShow={setOpenQuestion} />
    )}
    <ConfirmDialog open={confirming} title={toggleLabel}
      body={published ? t("examWorkspace.results.retractBody")
        // Releasing with answers still ungraded is allowed (some release the auto-graded part first), but never by accident.
        : pending > 0 ? t("examWorkspace.results.releaseBodyPending", { count: pending })
        : t("examWorkspace.results.releaseBody")}
      confirmLabel={toggleLabel} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
