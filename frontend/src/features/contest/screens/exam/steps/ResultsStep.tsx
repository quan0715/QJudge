import { useMemo, useState } from "react";
import { Grid, List } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { Button as KitButton, ConfirmDialog, SkeletonLine, StatusIndicator, ToolbarDivider, ToolbarSegment } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../../domain/gradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { ExamHeaderActions, useOpenStudent } from "../ExamWorkspaceSlots";
import {
  ATTENTION_RATE, OUTCOMES, composition, gradeBand, isScored, needsAttention, parseResultsState, sortStudents, studentOutcomes,
  type Outcome, type ResultsData, type ResultsLayout, type ResultsPerspective,
} from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { ResultsHeat } from "./results/ResultsHeat";
import { ResultsHero } from "./results/ResultsHero";
import { UnitStack, type StackItem } from "./results/UnitStack";
import { QuestionBars, type BarItem } from "./results/QuestionBars";
import { QuestionTiles } from "./results/QuestionTiles";
import { QuestionDetail } from "./results/QuestionDetail";
import { StudentTiles } from "./results/StudentTiles";
import { StudentList } from "./results/StudentList";
import { paperCellSearch } from "./results/resultsNavigation";
import styles from "./results/Results.module.scss";

const DASH = "—";
const PERSPECTIVES: ResultsPerspective[] = ["questions", "students"];
const LAYOUTS: ResultsLayout[] = ["tiles", "list"];
const LAYOUT_ICONS = { tiles: Grid, list: List } as const;
/** Old keys that once chose the view; any write drops them. */
const LEGACY_KEYS = ["tab", "grading_view", "mode"];
const TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const percent = (rate: number) => Math.round(rate * 100);
const GRADE_LEGEND = [["low", "examWorkspace.results.gradeLow"], ["mid", "examWorkspace.results.gradeMid"],
  ["pass", "examWorkspace.results.gradePass"], ["high", "examWorkspace.results.gradeHigh"]] as const;
/** Student columns are 5% of the full score wide. */
const STUDENT_STEP = 0.05;

type HeroModel = Omit<Parameters<typeof ResultsHero>[0], "loading" | "chart"> & { items: StackItem[]; bars: BarItem[]; step: number;
  ticks: { rate: number; label: string }[]; threshold: { rate: number; label: string }; average: { rate: number; label: string } | null };

function useHero(view: ResultsPerspective, data: ResultsData, maxTotal: number, summary: { averageScore: number; medianScore: number } | undefined): HeroModel {
  const { t } = useTranslation("contest");
  return useMemo(() => {
    if (view === "students") {
      const scored = data.students.filter((student) => student.total !== null);
      const totals = scored.map((student) => student.total as number);
      const line = maxTotal * ATTENTION_RATE;
      const graded = data.students.filter((student) => student.total !== null && !studentOutcomes(student.id, data).includes("pending")).length;
      const average = summary && totals.length ? summary.averageScore : null;
      return {
        kicker: t("examWorkspace.results.classAverage"),
        chip: summary && totals.length ? t("examWorkspace.results.medianChip", { value: formatScoreCompact(summary.medianScore) }) : undefined,
        value: average, suffix: "/ " + formatScoreCompact(maxTotal),
        stats: [
          { label: t("examWorkspace.results.highest"), value: totals.length ? formatScoreCompact(Math.max(...totals)) : DASH },
          { label: t("examWorkspace.results.lowest"), value: totals.length ? formatScoreCompact(Math.min(...totals)) : DASH },
          { label: t("examWorkspace.results.belowLine", { score: formatScoreCompact(line) }), value: String(totals.filter((total) => total < line).length), unit: t("examWorkspace.results.peopleUnit") },
          { label: t("examWorkspace.results.graded"), value: graded + " / " + data.students.length },
        ],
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
        threshold: { rate: ATTENTION_RATE, label: t("examWorkspace.results.passLine", { score: formatScoreCompact(line) }) },
        average: average !== null && maxTotal > 0
          ? { rate: average / maxTotal, label: t("examWorkspace.results.averagePin", { value: formatScoreCompact(average) }) } : null,
      };
    }
    const scored = data.questions.filter(isScored);
    const rates = scored.map((question) => question.rate as number);
    const mean = rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null;
    const blankest = [...scored].sort((a, b) => b.unanswered - a.unanswered)[0];
    return {
      kicker: t("examWorkspace.results.averageRate"),
      chip: t("examWorkspace.results.questionCount", { count: scored.length }),
      value: mean === null ? null : Math.round(mean * 1000) / 10, suffix: "%",
      stats: [
        { label: t("examWorkspace.results.highest"), value: rates.length ? percent(Math.max(...rates)) + "%" : DASH },
        { label: t("examWorkspace.results.lowest"), value: rates.length ? percent(Math.min(...rates)) + "%" : DASH },
        { label: t("examWorkspace.results.attentionQuestions"), value: String(scored.filter((question) => needsAttention(question.rate)).length), unit: t("examWorkspace.results.questionUnit") },
        { label: t("examWorkspace.results.mostBlank"), value: blankest && blankest.unanswered > 0 ? blankest.label + " · " + blankest.unanswered : DASH },
      ],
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
      threshold: { rate: ATTENTION_RATE, label: t("examWorkspace.results.attentionLine", { rate: percent(ATTENTION_RATE) }) },
      average: mean === null ? null : { rate: mean, label: t("examWorkspace.results.averagePin", { value: percent(mean) + "%" }) },
    };
  }, [view, data, maxTotal, summary, t]);
}

export default function ResultsStep({ contest, contestId }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { refreshAllAdminData } = useContestAdmin();
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const showStudent = useOpenStudent();
  const [searchParams, setSearchParams] = useSearchParams();
  const { page, view, layout } = parseResultsState(searchParams);
  const [version, setVersion] = useState(0);
  const dashboard = useContestResultDashboard(contest, version);
  const { data, isPaper, loading, error: dataError } = useResultsData(contest);
  const { appeals } = useGradeAppeals(contestId, isPaper, version);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);

  const summary = dashboard.data?.summary;
  const countedMax = data.questions.filter((question) => question.counted).reduce((sum, question) => sum + question.maxScore, 0);
  const maxTotal = summary?.maxTotalScore || countedMax;
  const hero = useHero(view, data, maxTotal, summary);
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

  function show(next: { view?: ResultsPerspective; layout?: ResultsLayout }) {
    const target = { view, layout, ...next };
    setHighlight(null);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      for (const key of LEGACY_KEYS) params.delete(key);
      params.delete("view");
      params.delete("layout");
      if (target.view !== "questions") params.set("view", target.view);
      if (target.layout !== "tiles") params.set("layout", target.layout);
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
  const studentProps = { data, maxTotal, coding: !isPaper, appealing, selected: selectedStudent, highlight, onHover: setHighlight,
    onOpen: openStudent, onOpenCell: openCell };

  function lower() {
    if (view === "students") return layout === "list" ? <StudentList {...studentProps} /> : <StudentTiles {...studentProps} />;
    return <QuestionTiles {...questionProps} />;
  }

  return <div className={styles.page}>
    <ExamHeaderActions>
      <div className={styles.headerTools} data-flush-edge>
        <div className={styles.headerStatus}>
          <StatusIndicator tone={published ? "success" : "neutral"}>
            {t(published ? "examWorkspace.results.statusPublished" : "examWorkspace.results.statusUnpublished")}
          </StatusIndicator>
        </div>
        <ToolbarDivider />
        {page === "overview" && <>
          <div role="group" aria-label={t("examWorkspace.results.views")} className={styles.headerGroup}>
            {PERSPECTIVES.map((item) => (
              <ToolbarSegment key={item} aria-pressed={view === item} selected={view === item} onClick={() => show({ view: item })}>
                {t("examWorkspace.results.view" + (item === "questions" ? "Questions" : "Students"))}
              </ToolbarSegment>
            ))}
          </div>
          <ToolbarDivider />
        </>}
        {/* Questions come only as tiles; students as tiles or a list. */}
        {page === "overview" && view === "students" && <>
          <div role="group" aria-label={t("examWorkspace.results.layouts")} className={styles.headerGroup}>
            {LAYOUTS.map((item) => {
              const Icon = LAYOUT_ICONS[item];
              const label = t("examWorkspace.results.layout" + item[0].toUpperCase() + item.slice(1));
              return (
                <ToolbarSegment key={item} square aria-label={label} title={label} aria-pressed={layout === item} selected={layout === item}
                  onClick={() => show({ layout: item })}><Icon size={16} aria-hidden="true" /></ToolbarSegment>
              );
            })}
          </div>
          <ToolbarDivider />
        </>}
        <div className={styles.headerPrimary}>
          <KitButton kind={published ? "secondary" : "primary"} disabled={busy} onClick={() => setConfirming(true)}>{toggleLabel}</KitButton>
        </div>
      </div>
    </ExamHeaderActions>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {loadError && <p className={styles.error} role="alert">{loadError}</p>}
    {page === "table" ? (
      <section className={styles.lower} aria-busy={loading || undefined}>
        {loading ? (
          <div className={styles.loading}>
            {[0, 1, 2, 3, 4, 5].map((index) => <SkeletonLine key={index} size="lg" width={index % 2 === 0 ? "86%" : "64%"} />)}
          </div>
        ) : (
          <ResultsHeat data={data} ranked={!isPaper} appealing={appealing} maxTotal={maxTotal} selected={selectedStudent}
            highlight={highlight} onHover={setHighlight} onOpenQuestion={setOpenQuestion}
            onOpenStudent={(studentId) => openStudent(studentId)} onOpenCell={openCell} />
        )}
      </section>
    ) : <>
    <ResultsHero {...hero} loading={loading || dashboard.loading}
      chart={<div data-results-list>
        {view === "students"
          ? <UnitStack items={hero.items} step={hero.step} ticks={hero.ticks} threshold={hero.threshold} average={hero.average}
            label={hero.chartTitle} highlight={highlight} onHover={setHighlight} onSelect={(id) => openStudent(id)}
            columnNote={(column, count) => t("examWorkspace.results.columnPeople", {
              from: formatScoreCompact(column * STUDENT_STEP * maxTotal),
              to: formatScoreCompact(Math.min(1, (column + 1) * STUDENT_STEP) * maxTotal), count,
            })} />
          : <QuestionBars items={hero.bars} label={hero.chartTitle} peopleUnit={t("examWorkspace.results.peopleUnit")}
            outcomeLabels={Object.fromEntries(OUTCOMES.map((outcome) => [outcome, t("examWorkspace.results.outcome." + outcome)])) as Record<Outcome, string>} highlight={highlight} onHover={setHighlight} onSelect={setOpenQuestion} />}
      </div>} />
    <section className={styles.lower} aria-busy={loading || undefined}>
      {loading ? (
        <div className={styles.loading}>
          {[0, 1, 2, 3, 4, 5].map((index) => <SkeletonLine key={index} size="lg" width={index % 2 === 0 ? "86%" : "64%"} />)}
        </div>
      ) : lower()}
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
