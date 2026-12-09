import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { updateContest } from "@/infrastructure/api/repositories";
import { Button as KitButton, ConfirmDialog, SkeletonLine, StatusIndicator, ToolbarDivider } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useContestResultDashboard } from "../../../components/admin/statistics/useContestResultDashboard";
import { useContest, useContestAdmin } from "../../../contexts";
import { examStepPath } from "../../../domain/examLifecycle";
import { useGradeAppeals } from "../../../hooks/useGradeAppeals";
import { isAwaitingStaff, isOpenAppeal } from "../../../domain/gradeAppeals";
import type { AdminPanelProps } from "../../../modules/types";
import { ExamHeaderActions, useOpenStudent } from "../ExamWorkspaceSlots";
import {
  ATTENTION_RATE, OUTCOMES, composition, gradeBand, isScored, parseResultsState, sortStudents,
  type Outcome, type ResultsData, type ResultsPerspective,
} from "./results/resultsModel";
import { useResultsData } from "./results/useResultsData";
import { ResultsHeat } from "./results/ResultsHeat";
import { ResultsHero, type HeroKpi } from "./results/ResultsHero";
import { StatusMenu } from "./results/StatusMenu";
import { UnitStack, type StackItem } from "./results/UnitStack";
import { QuestionBars, type BarItem } from "./results/QuestionBars";
import { QuestionTiles } from "./results/QuestionTiles";
import { QuestionDetail } from "./results/QuestionDetail";
import { StudentList } from "./results/StudentList";
import { paperCellSearch } from "./results/resultsNavigation";
import styles from "./results/Results.module.scss";

const DASH = "—";
/** Old keys that once chose the view or layout; any write drops them. */
const LEGACY_KEYS = ["tab", "grading_view", "mode", "layout"];
const TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const percent = (rate: number) => Math.round(rate * 100);
const GRADE_LEGEND = [["low", "examWorkspace.results.gradeLow"], ["mid", "examWorkspace.results.gradeMid"],
  ["pass", "examWorkspace.results.gradePass"], ["high", "examWorkspace.results.gradeHigh"]] as const;
/** Student columns are 5% of the full score wide. */
const STUDENT_STEP = 0.05;

type HeroModel = Omit<Parameters<typeof ResultsHero>[0], "loading" | "chart" | "kpis"> & { items: StackItem[]; bars: BarItem[]; step: number;
  ticks: { rate: number; label: string }[]; threshold: { rate: number; label: string }; average: { rate: number; label: string } | null;
  below: number; hardest: ResultsData["questions"][number] | undefined };

/** The lead is always the class average; the chart beside it follows the view. */
function useHero(view: ResultsPerspective, data: ResultsData, maxTotal: number, summary: { averageScore: number; medianScore: number } | undefined): HeroModel {
  const { t } = useTranslation("contest");
  return useMemo(() => {
    const scored = data.students.filter((student) => student.total !== null);
    const totals = scored.map((student) => student.total as number);
    const line = maxTotal * ATTENTION_RATE;
    const average = summary && totals.length ? summary.averageScore : null;
    // The question the class did worst on is the one to go over first.
    const hardest = [...data.questions.filter(isScored)].sort((a, b) => (a.rate as number) - (b.rate as number))[0];
    const lead = {
      kicker: t("examWorkspace.results.classAverage"),
      chip: summary && totals.length ? t("examWorkspace.results.medianChip", { value: formatScoreCompact(summary.medianScore) }) : undefined,
      value: average, suffix: "/ " + formatScoreCompact(maxTotal),
      below: totals.filter((total) => total < line).length,
      hardest,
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
        threshold: { rate: ATTENTION_RATE, label: t("examWorkspace.results.passLine", { score: formatScoreCompact(line) }) },
        average: average !== null && maxTotal > 0
          ? { rate: average / maxTotal, label: t("examWorkspace.results.averagePin", { value: formatScoreCompact(average) }) } : null,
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
      threshold: { rate: ATTENTION_RATE, label: t("examWorkspace.results.attentionLine", { rate: percent(ATTENTION_RATE) }) },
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

  const summary = dashboard.data?.summary;
  const countedMax = data.questions.filter((question) => question.counted).reduce((sum, question) => sum + question.maxScore, 0);
  const maxTotal = summary?.maxTotalScore || countedMax;
  const hero = useHero(view, data, maxTotal, summary);
  const order = useMemo(() => sortStudents(data.students).map((student) => student.id), [data.students]);
  const appealing = useMemo(() => new Set(appeals.filter(isOpenAppeal).map((appeal) => String(appeal.student_id))), [appeals]);
  const awaiting = appeals.filter(isAwaitingStaff).length;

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
    setHighlight(null);
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      for (const key of LEGACY_KEYS) params.delete(key);
      params.delete("view");
      if (target !== "questions") params.set("view", target);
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
  const studentProps = { data, maxTotal, coding: !isPaper, appealing, usernames, selected: selectedStudent, highlight, onHover: setHighlight,
    onOpen: openStudent, onOpenCell: openCell };

  const { hardest } = hero;
  const kpis: HeroKpi[] = [
    {
      key: "below", label: t("examWorkspace.results.belowLine", { score: formatScoreCompact(maxTotal * ATTENTION_RATE) }),
      value: String(hero.below), unit: t("examWorkspace.results.peopleUnit"), pressed: view === "students", onSelect: () => show("students"),
    },
    {
      key: "hardest", label: t("examWorkspace.results.hardestQuestion"),
      value: hardest ? t("examWorkspace.students.questionNumber", { label: hardest.label }) : DASH, unit: hardest ? percent(hardest.rate as number) + "%" : undefined, pressed: view === "questions",
      onSelect: () => {
        show("questions");
        if (hardest) setHighlight(hardest.id);
      },
    },
    ...(awaiting > 0 ? [{
      key: "appeals", label: t("examWorkspace.results.appealsWaiting"), value: String(awaiting), unit: t("examWorkspace.results.appealUnit"),
      tone: "warning" as const, onSelect: () => openGrading(""),
    }] : []),
  ];

  function lower() {
    if (view === "students") return <StudentList {...studentProps} />;
    return <QuestionTiles {...questionProps} />;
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
    <ResultsHero {...hero} kpis={kpis} loading={loading || dashboard.loading}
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
