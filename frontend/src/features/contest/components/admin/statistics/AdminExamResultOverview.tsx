import { useMemo } from "react";
import { LollipopChart } from "@carbon/charts-react";
import { ScaleTypes } from "@carbon/charts";
import "@carbon/charts-react/styles.css";
import { SkeletonPlaceholder, SkeletonText } from "@carbon/react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { formatScore } from "@/features/contest/utils/scoreFormat";
import { Numeral } from "@/shared/ui/kit";
import { MetricBlock } from "@/shared/ui/dashboard";
import type { ContestResultDashboard } from "./contestResultDashboard.types";
import styles from "./AdminExamResultOverview.module.scss";

const resolveCarbonChartTheme = (
  theme: string,
): "white" | "g10" | "g90" | "g100" => {
  switch (theme) {
    case "g10":
    case "g90":
    case "g100":
    case "white":
      return theme;
    default:
      return "white";
  }
};

const PASSING_SCORE_THRESHOLD_PERCENT = 60;

const getBucketUpperPercent = (label: string): number | null => {
  const values = label.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (values.length === 0) return null;
  return Math.max(...values);
};

const isFailingScoreBucket = (label: string) => {
  const upperPercent = getBucketUpperPercent(label);
  return (
    upperPercent !== null && upperPercent < PASSING_SCORE_THRESHOLD_PERCENT
  );
};

interface AdminExamResultOverviewProps {
  dashboard: ContestResultDashboard | null;
  loading: boolean;
  error: string | null;
  ink?: boolean;
}

export default function AdminExamResultOverview({
  dashboard,
  ink = false,
  loading,
  error,
}: AdminExamResultOverviewProps) {
  const { t } = useTranslation("contest");
  const { theme } = useTheme();

  const chartData = useMemo(
    () =>
      dashboard
        ? dashboard.scoreDistribution.map((bucket) => ({
            group: bucket.rangeLabel,
            value: bucket.count,
          }))
        : [],
    [dashboard],
  );
  const hasScoreDistributionData = useMemo(
    () => chartData.some((item) => item.value > 0),
    [chartData],
  );

  const chartTheme = resolveCarbonChartTheme(theme);
  const chartOptions = useMemo(
    () => ({
      title: "",
      height: "220px",
      theme: chartTheme,
      toolbar: { enabled: false },
      legend: { enabled: false },
      axes: {
        left: {
          mapsTo: "group",
          scaleType: ScaleTypes.LABELS,
          visible: false,
        },
        bottom: {
          mapsTo: "value",
          scaleType: ScaleTypes.LINEAR,
          visible: false,
        },
      },
      grid: {
        x: { enabled: false },
        y: { enabled: false },
      },
      color: {
        scale: (dashboard?.scoreDistribution ?? []).reduce<
          Record<string, string>
        >((acc, bucket) => {
          acc[bucket.rangeLabel] = isFailingScoreBucket(bucket.rangeLabel)
            ? "var(--cds-support-error)"
            : "var(--cds-link-primary)";
          return acc;
        }, {}),
      },
    }),
    [chartTheme, dashboard?.scoreDistribution],
  );

  if (loading) {
    return (
      <section className={styles.root} aria-label={t("statistics.resultOverview", "考試結果總覽")}>
        <div className={styles.contentGrid}>
          <div className={styles.chartColumn}>
            <SkeletonText heading width="7rem" />
            <SkeletonPlaceholder className={styles.chartSkeleton} />
          </div>
        </div>
      </section>
    );
  }

  if (error || !dashboard) {
    return (
      <section className={styles.root} aria-label={t("statistics.resultOverview", "考試結果總覽")}>
        <div className={styles.emptyState}>
          {error ?? t("statistics.noData", "無法載入資料")}
        </div>
      </section>
    );
  }

  if (ink) {
    const maxCount = Math.max(1, ...dashboard.scoreDistribution.map((bucket) => bucket.count));
    return <section aria-label={t("statistics.resultOverview")}>
      <h2 className={styles.distributionTitle}>{t("statistics.scoreDistribution")}</h2>
      {!hasScoreDistributionData ? <p className={styles.distributionEmpty}>{t("statistics.noScoreDistributionData", "尚無分數資料")}</p> :
      <div className={styles.distribution}>
        <div><span>{t("questionStats.average")}</span>
          <Numeral ink value={formatScore(dashboard.summary.averageScore)} suffix={"/ " + formatScore(dashboard.summary.maxTotalScore)} />
        </div>
        <dl className={styles.bins}>{dashboard.scoreDistribution.map((bucket) => <div key={bucket.rangeLabel}>
          <dt>{bucket.rangeLabel}</dt><dd>
            <span aria-hidden="true" className={styles.track}>
              <span className={styles.bar} style={{ width: (bucket.count / maxCount * 100) + "%" }} />
            </span>
            <span className={styles.count}>{t("examWorkspace.results.people", { count: bucket.count })}</span>
          </dd>
        </div>)}</dl>
      </div>}
    </section>;
  }

  return (
    <section className={styles.root} aria-label={t("statistics.resultOverview", "考試結果總覽")}>
      <div className={styles.contentGrid}>
        <div className={styles.chartColumn}>
          <MetricBlock
            label={t("statistics.scoreDistribution", "分數分布")}
            value={`${formatScore(dashboard.summary.averageScore)} / ${formatScore(dashboard.summary.maxTotalScore)}`}
          />
          <div className={styles.chartFrame}>
            {hasScoreDistributionData ? (
              <LollipopChart data={chartData} options={chartOptions} />
            ) : (
              <div className={styles.chartEmptyState}>
                {t("statistics.noScoreDistributionData", "尚無分數資料")}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
