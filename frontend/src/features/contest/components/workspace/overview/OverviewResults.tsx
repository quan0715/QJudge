import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Education, UserAvatar } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import { UnitStack, type StackItem } from "../../../screens/exam/steps/results/UnitStack";
import { ResultsHero } from "../../../screens/exam/steps/results/ResultsHero";
import { OUTCOMES, type Outcome } from "../../../screens/exam/steps/results/resultsModel";
import { resolveResultTileState } from "../../studentDashboard/studentDashboardState";
import { ReportQuestionChart, type QuestionShare } from "./ReportQuestionChart";
import type { StudentOverviewData } from "./useStudentOverviewData";

const TICKS = [0, 0.25, 0.5, 0.75, 1];
const noop = () => {};

const maxOf = (data: StudentOverviewData) =>
  data.scoreSummary?.summary.max_total_score || data.progressSummary.maxScore;

/** The class distribution with the student's own block marked, or null when there is no class summary. */
export function buildReportDistribution(data: StudentOverviewData, you: string): StackItem[] | null {
  const total = data.progressSummary.totalScore;
  const max = maxOf(data);
  if (!data.scoreSummary || data.scoreSummary.summary.average_score == null || total === null || !(max > 0)) return null;
  const rate = total / max;
  const buckets = data.scoreSummary.score_distribution;
  // One anonymous block per classmate in their 10% band; the student's own block replaces one in theirs.
  const ownBucket = Math.min(buckets.length - 1, Math.floor(rate * 10 + 1e-9));
  const items: StackItem[] = [];
  buckets.forEach((bucket, index) => {
    const others = index === ownBucket ? Math.max(0, bucket.count - 1) : bucket.count;
    for (let n = 0; n < others; n += 1) items.push({ id: index + "-" + n, rate: index / 10 + 0.05, title: "" });
  });
  items.push({ id: "me", rate: Math.min(1, rate), title: you });
  return items;
}

const TILE_OUTCOME = {
  full: "full",
  accepted: "full",
  partial: "partial",
  zero: "zero",
  attempted: "zero",
  unanswered: "blank",
  answered: "pending",
} as const satisfies Record<ReturnType<typeof resolveResultTileState>, Outcome>;

const signed = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : "") + formatScoreCompact(Math.abs(value));

/**
 * The report's lead, laid out like the teacher's results dashboard: one large figure with a chart beside it.
 * "Your score" pairs the total with how each question went; "class average" pairs the average with the class
 * distribution, the student's own block the only one marked. Without a class summary there is only the first.
 */
export function ReportHero({ contest, data }: { contest: ContestDetail; data: StudentOverviewData }) {
  const { t } = useTranslation("contest");
  const [view, setView] = useState<"mine" | "class">("mine");
  const [slide, setSlide] = useState<"forward" | "back">();
  const { progressSummary, resultItems, scoreSummary } = data;
  const total = progressSummary.totalScore;
  const max = maxOf(data);
  const average = scoreSummary?.summary.average_score ?? null;
  const median = scoreSummary?.summary.median_score ?? null;
  const you = t("studentWorkspace.overview.results.you", "你");
  const distribution = buildReportDistribution(data, you);
  const full = resultItems.filter((item) => item.score !== null && item.maxScore > 0 && item.score >= item.maxScore).length;
  const outcomeLabel = (outcome: Outcome) =>
    t("examWorkspace.results.outcome." + outcome, { full: "滿分", partial: "部分得分", zero: "0 分", blank: "空白", pending: "待批改" }[outcome]);
  // Per-question class figures, when the class summary carries them: the share of points the class earned.
  const classFigures = new Map((scoreSummary?.questions ?? []).map((question) => [question.question_id, question]));
  // A coding problem is keyed by its contest binding here, but the class figures by the problem itself.
  const bindingProblems = new Map(contest.problems.map((problem) => [problem.id, problem.problemId]));
  const classFigure = (key: string) => classFigures.get(key) ?? classFigures.get(bindingProblems.get(key) ?? "");
  const compare = resultItems.some((item) => classFigure(item.key) !== undefined);
  const averageWord = t("studentWorkspace.page.classAverage", "班級平均");
  const shares: QuestionShare[] = resultItems.map((item) => {
    const outcome = TILE_OUTCOME[resolveResultTileState(item)];
    const score = item.score === null ? "—" : formatScoreCompact(item.score);
    const figure = classFigure(item.key);
    const max = formatScoreCompact(item.maxScore);
    return {
      id: item.key,
      label: item.label,
      scoreText: score + " / " + max,
      average: figure ? figure.score_rate / 100 : undefined,
      averageText: figure ? formatScoreCompact(figure.average_score) + " / " + max : undefined,
      title:
        item.label + " · " + score + " / " + max +
        (figure ? " · " + averageWord + " " + figure.score_rate + "%" : ""),
      rate: item.score !== null && item.maxScore > 0 ? item.score / item.maxScore : 0,
      outcome,
    };
  });
  const chartLabel = compare
    ? t("studentWorkspace.page.questionCompare", "各題與班級平均")
    : t("studentWorkspace.page.questionShares", "各題得分分布");
  const present = OUTCOMES.filter((outcome) => shares.some((share) => share.outcome === outcome));
  const current = distribution ? view : "mine";
  const select = (next: "mine" | "class") => {
    if (next === current) return;
    setSlide(next === "class" ? "forward" : "back");
    setView(next);
  };
  const views = distribution
    ? [
        { key: "mine", label: t("studentWorkspace.page.yourScore", "你的成績"), icon: UserAvatar, pressed: current === "mine", onSelect: () => select("mine") },
        { key: "class", label: t("studentWorkspace.page.classAverage", "班級平均"), icon: Education, pressed: current === "class", onSelect: () => select("class") },
      ]
    : [];
  const gap = total !== null && average !== null ? total - average : null;
  const fullLabel =
    contest.contestType === "coding"
      ? t("studentWorkspace.overview.results.solved", "通過題數")
      : t("studentWorkspace.overview.results.full", "滿分題數");

  const hero =
    current === "mine"
      ? {
          kicker: t("studentWorkspace.page.yourTotal", "你的總分"),
          value: total,
          stats: [
            ...(gap !== null ? [{ label: t("studentWorkspace.overview.results.gap", "與平均差距"), value: signed(gap) }] : []),
            { label: fullLabel, value: String(full), unit: "/ " + resultItems.length },
          ],
          chartTitle: chartLabel,
          legend: [
            ...present.map((outcome) => ({
              outcome,
              label: outcomeLabel(outcome),
              count: String(shares.filter((share) => share.outcome === outcome).length),
            })),
            ...(compare ? [{ mark: "average" as const, label: averageWord }] : []),
          ],
          chart: <ReportQuestionChart items={shares} label={chartLabel} />,
        }
      : {
          kicker: t("studentWorkspace.page.classAverage", "班級平均"),
          value: average,
          stats: [
            ...(median !== null ? [{ label: t("studentWorkspace.overview.results.median", "中位數"), value: formatScoreCompact(median) }] : []),
            ...(total !== null ? [{ label: t("studentWorkspace.page.yourTotal", "你的總分"), value: formatScoreCompact(total) }] : []),
            ...(gap !== null ? [{ label: t("studentWorkspace.overview.results.gap", "與平均差距"), value: signed(gap) }] : []),
          ],
          chartTitle: t("studentWorkspace.overview.results.distribution", "全班分數分布"),
          legend: [],
          chart: distribution && <ReportDistribution data={data} items={distribution} />,
        };

  return (
    <ResultsHero
      {...hero}
      viewsLabel={t("examWorkspace.results.views", "顯示方式")}
      views={views}
      suffix={"/ " + formatScoreCompact(max)}
      loading={false}
      slide={slide}
    />
  );
}

/** The class distribution; only the student's own block is marked and nobody else is named. */
export function ReportDistribution({ data, items }: { data: StudentOverviewData; items: StackItem[] }) {
  const { t } = useTranslation("contest");
  const max = maxOf(data);
  const average = data.scoreSummary?.summary.average_score ?? 0;
  return (
    <UnitStack
      anonymous
      items={items}
      step={0.1}
      ticks={TICKS.map((rate) => ({ rate, label: formatScoreCompact(rate * max) }))}
      average={{ rate: average / max, label: t("studentWorkspace.overview.results.average", "班平均") + " " + formatScoreCompact(average) }}
      highlight="me"
      columnNote={(column, count) =>
        t("examWorkspace.results.columnPeople", {
          from: formatScoreCompact(column * 0.1 * max),
          to: formatScoreCompact(Math.min(1, (column + 1) * 0.1) * max),
          count,
          defaultValue: "{{from}}–{{to}} 分 · 共 {{count}} 人",
        })
      }
      selectedColumn={null}
      onHover={noop}
      onSelectColumn={noop}
      label={t("studentWorkspace.overview.results.distribution", "全班分數分布")}
    />
  );
}
