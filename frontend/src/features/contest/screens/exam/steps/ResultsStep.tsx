import { useMemo, useState } from "react";
import { ChartColumn, UserMultiple } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { Button as KitButton, ConfirmDialog, StatusIndicator, ToolbarDivider } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../../domain/gradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { ExamHeaderActions, useOpenStudent } from "../ExamWorkspaceSlots";
import {
  OUTCOMES, columnMembers, composition, gradeBand, parseResultsState, sortStudents,
  type Outcome, type ResultsData, type ResultsPerspective,
} from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { ResultsHeat } from "./results/ResultsHeat";
import { ResultsHero, type HeroView } from "./results/ResultsHero";
import { StatusMenu } from "./results/StatusMenu";
import { UnitStack, type StackItem } from "./results/UnitStack";
import { QuestionBars, type BarItem } from "./results/QuestionBars";
import { QuestionTiles } from "./results/QuestionTiles";
import { QuestionDetail } from "./results/QuestionDetail";
import { StudentList, StudentListSkeleton } from "./results/StudentList";
import { paperCellSearch } from "./results/resultsNavigation";
import styles from "./results/Results.module.scss";

const DASH = "—";
const PERSPECTIVES: ResultsPerspective[] = ["students", "questions"];
const VIEW_ICONS = { students: UserMultiple, questions: ChartColumn } as const;
/** Old keys that once chose the view or layout; any write drops them. */
const LEGACY_KEYS = ["tab", "grading_view", "mode", "layout"];
const TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const percent = (rate: number) => Math.round(rate * 100);
const GRADE_LEGEND = [["low", "examWorkspace.results.gradeLow"], ["mid", "examWorkspace.results.gradeMid"],
  ["pass", "examWorkspace.results.gradePass"], ["high", "examWorkspace.results.gradeHigh"]] as const;
/** Student columns are 5% of the full score wide. */
const STUDENT_STEP = 0.05;

type HeroModel = Omit<Parameters<typeof ResultsHero>[0], "loading" | "chart" | "views" | "viewsLabel"> & { items: StackItem[]; bars: BarItem[]; step: number;
  ticks: { rate: number; label: string }[]; average: { rate: number; label: string } | null;
};

/** The lead is always the class average; the chart beside it follows the view. */
function useHero(view: ResultsPerspective, data: ResultsData, maxTotal: number, summary: { averageScore: number; medianScore: number } | undefined): HeroModel {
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
  }, [view, data, maxTotal, summary, t]);
}

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { participants, refreshAllAdminData } = useContestAdmin();
  const usernames = useMemo(() => new Map(participants.map((participant) => [participant.userId, participant.username])), [participants]);
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const showStudent = useOpenStudent();
  const [searchParams, setSearchParams] = useSearchParams();
  const { page, view } = parseResultsState(searchParams);
  const [version, setVersion] = useState(0);
  const dashboard = useContestResultDashboard(contest, version);
  const { data, isPaper, loading, error: dataError } = useResultsData(contest);
  const { appeals } = useGradeAppeals(contestId, isPaper, version);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  /** The score column picked in the student chart; the list below shows only its students. */
  const [column, setColumn] = useState<number | null>(null);
  /** Whether the teacher has switched dashboards yet: only a switch slides the chart and list in. */
  const [switched, setSwitched] = useState(false);
  const slide = switched ? (view === "students" ? "back" : "forward") : undefined;

  const summary = dashboard.data?.summary;
  const countedMax = data.questions.filter((question) => question.counted).reduce((sum, question) => sum + question.maxScore, 0);
  const maxTotal = summary?.maxTotalScore || countedMax;
  const hero = useHero(view, data, maxTotal, summary);
  const members = useMemo(() => (column === null ? null : columnMembers(hero.items, STUDENT_STEP, column)), [column, hero.items]);
  const listed = useMemo(() => (members ? { ...data, students: data.students.filter((student) => members.has(student.id)) } : data), [data, members]);
  const order = useMemo(() => sortStudents(data.students).map((student) => student.id), [data.students]);
  const appealing = useMemo(() => new Set(appeals.filter(isOpenAppeal).map((appeal) => String(appeal.student_id))), [appeals]);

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

  function show(target: ResultsPerspective) {
    setSwitched(true);
    setHighlight(null);
    setColumn(null);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      for (const key of LEGACY_KEYS) params.delete(key);
      params.delete("view");
      if (target !== "students") params.set("view", target);
      return params;
    }, { replace: true });
  }

  function openGrading(search: string) {
    if (classroomId) navigate({ pathname: examStepPath(classroomId, contestId, "grade"), search });
  }

  const openStudent = (studentId: string, ids: string[] = order) => showStudent?.(studentId, ids);
  const openCell = isPaper ? (questionId: string, studentId: string) => openGrading(paperCellSearch(questionId, studentId)) : undefined;
  const selectedStudent = searchParams.get("student");
  const detailIndex = data.questions.findIndex((question) => question.id === openQuestion);
  const questionProps = { questions: data.questions, data, openId: openQuestion, highlight, onHover: setHighlight, onOpen: setOpenQuestion };
  const studentProps = { data: listed, maxTotal, coding: !isPaper, appealing, usernames, selected: selectedStudent, highlight, onHover: setHighlight,
    onOpen: openStudent, onOpenCell: openCell };

  const views: HeroView[] = PERSPECTIVES.map((item) => ({
    key: item, label: t(item === "questions" ? "examWorkspace.results.questionsDashboard" : "examWorkspace.results.studentsDashboard"), icon: VIEW_ICONS[item],
    pressed: view === item, onSelect: () => show(item),
  }));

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
      )} /> : <QuestionTiles {...questionProps} />}
    </div>;
  }

  return <div className={styles.page}>
    <ExamHeaderActions>
      <div className={styles.headerTools} data-flush-edge>
        {/* Releasing is the last step of the exam, so it is the page's one button; retracting is rare and waits behind the status. */}
        {published ? (
          <StatusMenu label={t("examWorkspace.results.statusPublished")} actionLabel={toggleLabel} disabled={busy} onAction={() => setConfirming(true)}>
            <StatusIndicator tone="success">{t("examWorkspace.results.statusPublished")}</StatusIndicator>
          </StatusMenu>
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
    {page === "table" ? (
      <section className={styles.lower} aria-busy={loading || undefined}>
        {loading ? <StudentListSkeleton /> : (
          <ResultsHeat data={data} ranked={!isPaper} appealing={appealing} selected={selectedStudent}
            highlight={highlight} onHover={setHighlight} onOpenQuestion={setOpenQuestion}
            onOpenStudent={(studentId) => openStudent(studentId)} onOpenCell={openCell} />
        )}
      </section>
    ) : <>
    <ResultsHero {...hero} viewsLabel={t("examWorkspace.results.views")} views={views} loading={loading || dashboard.loading} slide={slide}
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
    <ConfirmDialog open={confirming} title={toggleLabel} body={t(published ? "examWorkspace.results.retractBody" : "examWorkspace.results.releaseBody")}
      confirmLabel={toggleLabel} cancelLabel={tc("button.cancel")} onCancel={() => setConfirming(false)} onConfirm={() => void act()} danger={published} />
  </div>;
}
