import { useEffect, useState, type ChangeEvent, type ComponentType } from "react";
import {
  Button,
  OverflowMenu,
  OverflowMenuItem,
  Search,
  SelectableTag,
  SkeletonPlaceholder,
  SkeletonText,
  Tag,
} from "@carbon/react";
import { Close, Filter } from "@carbon/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslation } from "react-i18next";
import type { ContestType } from "@/core/entities/contest.entity";
import { getQuestionTypeLabel } from "@/features/contest/constants/examLabels";
import { formatPaperQuestionLabel } from "@/features/contest/domain/paperQuestionLabels";
import { formatScore } from "@/features/contest/utils/scoreFormat";
import type {
  ContestResultDashboard,
  DashboardQuestionDetail,
  DashboardQuestionSummary,
} from "./contestResultDashboard.types";
import { EXAM_QUESTION_TYPE_ICON } from "@/shared/ui/examQuestionTypeVisual";
import { resolveExamQuestionTypeFromRaw } from "@/shared/ui/questionVisual";
import { BlockHeader } from "@/shared/ui/dashboard";
import styles from "./AdminQuestionStatsGallery.module.scss";

interface AdminQuestionStatsGalleryProps {
  contestType: ContestType;
  dashboard: ContestResultDashboard | null;
  loading: boolean;
  error: string | null;
  loadQuestionDetail: (questionId: string) => Promise<void>;
  detailLoadingIds: Record<string, boolean>;
  detailErrors: Record<string, string>;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  questionKindFilter?: string;
  onQuestionKindFilterChange?: (kind: string) => void;
  showFilterToolbar?: boolean;
  embedded?: boolean;
  rows?: boolean;
}

type AttentionToneKey = "critical" | "warning" | "success";
type FocusMetricKey = "score_rate" | "missing_rate" | "zero_rate";
type FilterOption = { id: string; label: string };

const getQuestionLabel = (question: DashboardQuestionSummary) =>
  formatPaperQuestionLabel(question.questionLabel ?? question.order + 1);

const focusMetrics: Array<{
  key: FocusMetricKey;
  label: string;
  description: string;
}> = [
  {
    key: "score_rate",
    label: "得分率",
    description: "低得分率優先",
  },
  {
    key: "missing_rate",
    label: "未作答率",
    description: "未作答比例高優先",
  },
  {
    key: "zero_rate",
    label: "零分率",
    description: "零分比例高優先",
  },
];

export default function AdminQuestionStatsGallery({
  contestType,
  dashboard,
  loading,
  error,
  loadQuestionDetail,
  detailLoadingIds,
  detailErrors,
  searchQuery: controlledSearchQuery,
  onSearchQueryChange,
  questionKindFilter: controlledQuestionKindFilter,
  onQuestionKindFilterChange,
  showFilterToolbar = true,
  embedded = false, rows = false,
}: AdminQuestionStatsGalleryProps) {
  const { t } = useTranslation("contest");
  const [focusMetric, setFocusMetric] = useState<FocusMetricKey>("score_rate");
  const [uncontrolledSearchQuery, setUncontrolledSearchQuery] = useState("");
  const [uncontrolledQuestionKindFilter, setUncontrolledQuestionKindFilter] =
    useState<string>("all");
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    null,
  );
  const searchQuery = controlledSearchQuery ?? uncontrolledSearchQuery;
  const questionKindFilter =
    controlledQuestionKindFilter ?? uncontrolledQuestionKindFilter;
  const handleSearchQueryChange = (query: string) => {
    onSearchQueryChange?.(query);
    if (controlledSearchQuery === undefined) {
      setUncontrolledSearchQuery(query);
    }
  };
  const handleQuestionKindFilterChange = (kind: string) => {
    onQuestionKindFilterChange?.(kind);
    if (controlledQuestionKindFilter === undefined) {
      setUncontrolledQuestionKindFilter(kind);
    }
  };

  const questions = dashboard?.questions;
  useEffect(() => {
    if (!selectedQuestionId || !questions?.some((question) => question.questionId === selectedQuestionId)) return;
    void loadQuestionDetail(selectedQuestionId);
  }, [loadQuestionDetail, questions, selectedQuestionId]);

  useEffect(() => {
    if (!selectedQuestionId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedQuestionId(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedQuestionId]);

  if (contestType === "coding") return null;

  if (loading) {
    return (
      <section className={`${styles.root} ${embedded ? styles.embedded : ""}`} aria-label={t("questionStats.title", "各題作答數據")}>
        <GalleryHeader rows={rows}
          focusMetric={focusMetric}
          onFocusMetricChange={setFocusMetric}
        />
        <div className={styles.grid}>
          {Array.from({ length: 6 }).map((_, index) => (
            <div className={styles.skeletonCard} key={index}>
              <SkeletonText width="4rem" />
              <SkeletonText heading width="80%" />
              <SkeletonText width="60%" />
              <SkeletonPlaceholder className={styles.progressSkeleton} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (error || !dashboard) {
    return (
      <section className={`${styles.root} ${embedded ? styles.embedded : ""}`} aria-label={t("questionStats.title", "各題作答數據")}>
        <GalleryHeader rows={rows}
          focusMetric={focusMetric}
          onFocusMetricChange={setFocusMetric}
        />
        <div className={styles.emptyState}>{error ?? t("questionStats.loadFailed", "無法載入題目資料")}</div>
      </section>
    );
  }

  const questionKindOptions: FilterOption[] = [
    { id: "all", label: t("questionStats.allTypes", "全部題型") },
    ...Array.from(new Set(dashboard.questions.map((question) => question.kind)))
      .sort()
      .map((kind) => ({
        id: kind,
        label: getQuestionVisual(kind).label,
      })),
  ];
  const selectedQuestionKind =
    questionKindOptions.find((item) => item.id === questionKindFilter) ??
    questionKindOptions[0];
  const sortedQuestions = dashboard.questions
    .filter((question) => {
      if (
        questionKindFilter !== "all" &&
        question.kind !== questionKindFilter
      ) {
        return false;
      }
      const normalizedQuery = searchQuery.trim().toLowerCase();
      if (!normalizedQuery) return true;
      return [
        getQuestionLabel(question),
        question.title,
        getQuestionVisual(question.kind).label,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    })
    .sort((a, b) =>
      compareQuestionsByFocusMetric(
        a,
        b,
        focusMetric,
        dashboard.contest.participantCount,
      ),
    );
  const selectedQuestion =
    sortedQuestions.find(
      (question) => question.questionId === selectedQuestionId,
    ) ?? null;
  const selectedDetail = selectedQuestionId
    ? (dashboard.details[selectedQuestionId] ?? null)
    : null;
  const selectedDetailLoading = selectedQuestionId
    ? Boolean(detailLoadingIds[selectedQuestionId])
    : false;
  const selectedDetailError = selectedQuestionId
    ? (detailErrors[selectedQuestionId] ?? null)
    : null;

  return (
    <section className={`${styles.root} ${embedded ? styles.embedded : ""}`} aria-label={t("questionStats.title", "各題作答數據")}>
      <GalleryHeader rows={rows}
        count={sortedQuestions.length}
        focusMetric={focusMetric}
        onFocusMetricChange={setFocusMetric}
        searchQuery={searchQuery}
        onSearchChange={(event) => handleSearchQueryChange(event.target.value)}
        onSearchClear={() => handleSearchQueryChange("")}
        questionKindOptions={questionKindOptions}
        selectedQuestionKind={selectedQuestionKind}
        onQuestionKindChange={handleQuestionKindFilterChange}
        showFilterToolbar={showFilterToolbar}
      />
      {sortedQuestions.length === 0 ? (
        <div className={styles.emptyState}>{t("questionStats.empty", "目前沒有題目資料")}</div>
      ) : (
        <div className={rows ? styles.rows : styles.grid}>
          {sortedQuestions.map((question) => (
            <QuestionStatsCard row={rows}
              key={question.questionId}
              question={question}
              participantCount={dashboard.contest.participantCount}
              focusMetric={focusMetric}
              onOpen={() => setSelectedQuestionId(question.questionId)}
            />
          ))}
        </div>
      )}
      <AnimatePresence>
        {selectedQuestion ? (
          <QuestionStatsDrawer
            question={selectedQuestion}
            detail={selectedDetail}
            loading={selectedDetailLoading}
            error={selectedDetailError}
            onClose={() => setSelectedQuestionId(null)}
          />
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function GalleryHeader({
  rows,
  count,
  focusMetric,
  onFocusMetricChange,
  searchQuery = "",
  onSearchChange,
  onSearchClear,
  questionKindOptions = [],
  selectedQuestionKind,
  onQuestionKindChange,
  showFilterToolbar = true,
}: {
  rows?: boolean;
  count?: number;
  focusMetric: FocusMetricKey;
  onFocusMetricChange: (metric: FocusMetricKey) => void;
  searchQuery?: string;
  onSearchChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onSearchClear?: () => void;
  questionKindOptions?: FilterOption[];
  selectedQuestionKind?: FilterOption;
  onQuestionKindChange?: (kind: string) => void;
  showFilterToolbar?: boolean;
}) {
  const { t } = useTranslation("contest");
  const selectedMetric = focusMetrics.find((item) => item.key === focusMetric);
  const showToolbar =
    showFilterToolbar && Boolean(onSearchChange && onQuestionKindChange);
  const isFilterActive =
    selectedQuestionKind != null && selectedQuestionKind.id !== "all";
  return (
    <div className={styles.header}>
      <BlockHeader
        title={t("questionStats.title", "各題作答數據")}
        description={!rows && selectedMetric ? t(`questionStats.focus.${selectedMetric.key}.description`, selectedMetric.description) : undefined}
        actions={typeof count === "number" ? <Tag type="cool-gray" size="sm">{count} {t("questionStats.questionsUnit", "題")}</Tag> : undefined}
      />
      <div className={styles.focusGroup} role="group" aria-label={t("questionStats.focusGroup", "關注數據")}>
        {focusMetrics.map((item) => (
          <SelectableTag
            key={item.key}
            text={t(`questionStats.focus.${item.key}.label`, item.label)}
            size="sm"
            selected={item.key === focusMetric}
            onClick={() => onFocusMetricChange(item.key)}
          />
        ))}
      </div>
      {showToolbar ? (
        <div
          className={`${styles.filterToolbar} ${
            isFilterActive ? styles.filterToolbarActive : ""
          }`}
        >
          <Search
            id="overview-question-stats-search"
            labelText={t("questionStats.search", "搜尋題目")}
            placeholder={t("questionStats.searchPlaceholder", "搜尋題號或題目")}
            value={searchQuery}
            onChange={onSearchChange}
            onClear={onSearchClear}
            size="md"
            className={styles.filterToolbarSearch}
          />
          <OverflowMenu
            renderIcon={Filter}
            iconDescription={t("questionStats.filterTypes", "篩選題型")}
            size="md"
            flipped
            className={styles.filterToolbarMenu}
            aria-label={t("questionStats.filterTypes", "篩選題型")}
          >
            {questionKindOptions.map((option) => (
              <OverflowMenuItem
                key={option.id}
                itemText={
                  selectedQuestionKind?.id === option.id
                    ? `✓  ${option.label}`
                    : option.label
                }
                onClick={() => onQuestionKindChange?.(option.id)}
              />
            ))}
          </OverflowMenu>
        </div>
      ) : null}
    </div>
  );
}

function QuestionStatsCard({
  row,
  question,
  participantCount,
  focusMetric,
  onOpen,
}: {
  question: DashboardQuestionSummary;
  participantCount: number;
  focusMetric: FocusMetricKey;
  row?: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("contest");
  const questionVisual = getQuestionVisual(question.kind);
  const missingPercent =
    participantCount > 0
      ? Math.round((question.missingCount / participantCount) * 100)
      : 0;
  const focus = getQuestionFocusMetric(question, participantCount, focusMetric);

  if (row) return <button type="button" className={styles.questionRow} onClick={onOpen}>
    <span>{getQuestionLabel(question)}</span>
    <span className={styles.questionName}>{question.title}</span>
    <span>{t("questionStats.average")} {formatScore(question.averageScore)} / {formatScore(question.maxScore)}</span>
    <span>{t(`questionStats.focus.${focusMetric}.label`)} {formatScore(focus.value)}%</span>
  </button>;
  return (
    <button type="button" className={styles.card} onClick={onOpen}>
      <div className={styles.cardMeta}>
        <div className={styles.cardMetaLeft}>
          {questionVisual.Icon ? <questionVisual.Icon size={14} /> : null}
          <span>{getQuestionLabel(question)}</span>
          <span>{questionVisual.label}</span>
        </div>
      </div>
      <h4 className={styles.cardTitle}>{question.title}</h4>
      <div className={styles.statRow}>
        <span>
          {t("questionStats.average", "平均")} {formatScore(question.averageScore)} / {formatScore(question.maxScore)}
        </span>
        <span>{question.answerCount} {t("questionStats.answered", "人作答")}</span>
        <span>
          {t("questionStats.unansweredCount", "未作答 {{count}} 人", { count: question.missingCount })}
          {missingPercent > 0 ? ` · ${missingPercent}%` : ""}
        </span>
      </div>
      <RateBar label={t(`questionStats.focus.${focusMetric}.label`, focus.label)} value={focus.value} tone={focus.tone} />
    </button>
  );
}

function QuestionStatsDrawer({
  question,
  detail,
  loading,
  error,
  onClose,
}: {
  question: DashboardQuestionSummary;
  detail: DashboardQuestionDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("contest");
  const questionVisual = getQuestionVisual(question.kind);
  const maxBandValue = detail
    ? Math.max(...detail.scoreBands.map((band) => band.count), 0)
    : 0;

  return (
    <motion.div
      className={styles.drawerLayer}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      <motion.button
        type="button"
        className={styles.drawerBackdrop}
        aria-label={t("questionStats.closeBackdrop", "關閉題目作答數據背景")}
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
      />
      <motion.aside
        key={question.questionId}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label={`${getQuestionLabel(question)} ${t("questionStats.drawerLabel", "作答數據")}`}
        initial={{ x: 24, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 24, opacity: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
      >
        <div className={styles.drawerHeader}>
          <div>
            <h3>
              {questionVisual.Icon ? <questionVisual.Icon size={18} /> : null}
              {getQuestionLabel(question)} · {questionVisual.label}
            </h3>
            <p>{question.title}</p>
          </div>
          <Button
            kind="ghost"
            hasIconOnly
            renderIcon={Close}
            iconDescription={t("questionStats.closeDrawer", "關閉題目作答數據")}
            onClick={onClose}
          />
        </div>
        <div className={styles.drawerMetrics}>
          <div>
            <span>{t("questionStats.average", "平均")}</span>
            <strong>
              {formatScore(question.averageScore)} / {formatScore(question.maxScore)}
            </strong>
          </div>
          <div>
            <span>{t("questionStats.answeredLabel", "作答")}</span>
            <strong>{question.answerCount}</strong>
          </div>
          <div>
            <span>{t("questionStats.unanswered", "未作答")}</span>
            <strong>{question.missingCount}</strong>
          </div>
        </div>
        {loading ? (
          <div
            className={styles.drawerSkeleton}
            data-testid="question-drawer-skeleton"
          >
            <SkeletonText heading width="8rem" />
            <SkeletonText width="100%" />
            <SkeletonText width="70%" />
            <SkeletonPlaceholder className={styles.drawerBarSkeleton} />
            <SkeletonPlaceholder className={styles.drawerBarSkeleton} />
          </div>
        ) : error ? (
          <div className={styles.drawerEmptyState}>{error}</div>
        ) : detail ? (
          <div className={styles.drawerBody}>
            {isSubjectiveDetail(detail) ? (
              <section className={styles.drawerSection}>
                <div className={styles.drawerSectionHeader}>
                  <h4>{t("questionStats.gradingProgress", "批改進度")}</h4>
                  <span>
                    {detail.gradingProgress.graded} /{" "}
                    {detail.gradingProgress.total}
                  </span>
                </div>
                <RateBar
                  label={t("questionStats.gradedRate", "批改率")}
                  value={
                    detail.gradingProgress.total > 0
                      ? (detail.gradingProgress.graded /
                          detail.gradingProgress.total) *
                        100
                      : 0
                  }
                  tone={
                    detail.gradingProgress.graded < detail.gradingProgress.total
                      ? "warning"
                      : "success"
                  }
                />
              </section>
            ) : null}
            {isObjectiveDetail(detail) ? (
              <section className={styles.drawerSection}>
                <h4>{t("questionStats.optionDistribution", "選項分布")}</h4>
                <MetricRows
                  rows={detail.optionDistribution.map((option) => ({
                    key: option.label,
                    label: option.label,
                    value: option.count,
                    maxValue: Math.max(
                      ...detail.optionDistribution.map((item) => item.count),
                      0,
                    ),
                    meta: `${option.count} · ${option.percent}%`,
                    tone: option.isCorrect ? "success" : "default",
                  }))}
                  emptyText={t("questionStats.noOptions", "目前沒有選項資料")}
                />
              </section>
            ) : null}
            <section className={styles.drawerSection}>
              <h4>{t("questionStats.scoreDistribution", "分數分布")}</h4>
              <MetricRows
                rows={detail.scoreBands.map((band) => ({
                  key: band.label,
                  label: band.label,
                  value: band.count,
                  maxValue: maxBandValue,
                  meta: `${band.count}`,
                  tone: "default",
                }))}
                emptyText={t("questionStats.noGradedScores", "目前沒有已批改分數")}
              />
            </section>
          </div>
        ) : (
          <div
            className={styles.drawerSkeleton}
            data-testid="question-drawer-skeleton"
          >
            <SkeletonText heading width="8rem" />
            <SkeletonText width="100%" />
            <SkeletonPlaceholder className={styles.drawerBarSkeleton} />
          </div>
        )}
      </motion.aside>
    </motion.div>
  );
}

function MetricRows({
  rows,
  emptyText,
}: {
  rows: Array<{
    key: string;
    label: string;
    value: number;
    maxValue: number;
    meta: string;
    tone: "default" | "success";
  }>;
  emptyText: string;
}) {
  if (rows.length === 0) {
    return <div className={styles.drawerEmptyState}>{emptyText}</div>;
  }

  return (
    <div className={styles.metricRows}>
      {rows.map((row) => (
        <div className={styles.metricRow} key={row.key}>
          <div className={styles.metricRowHeader}>
            <span>{row.label}</span>
            <strong>{row.meta}</strong>
          </div>
          <div className={styles.metricTrack}>
            <div
              className={`${styles.metricFill} ${
                row.tone === "success" ? styles.metricFillSuccess : ""
              }`}
              style={{
                width: `${row.maxValue > 0 ? (row.value / row.maxValue) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function RateBar({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: AttentionToneKey;
}) {
  const boundedValue = Math.max(0, Math.min(100, value));
  return (
    <div
      className={styles.rateBar}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(boundedValue)}
    >
      <div className={styles.rateBarHeader}>
        <span>{label}</span>
        <strong>{Math.round(boundedValue)}%</strong>
      </div>
      <div className={styles.rateBarTrack}>
        <div
          className={`${styles.rateBarFill} ${
            tone === "critical"
              ? styles.rateBarFillCritical
              : tone === "warning"
                ? styles.rateBarFillWarning
                : styles.rateBarFillSuccess
          }`}
          style={{ width: `${boundedValue}%` }}
        />
      </div>
    </div>
  );
}

function getQuestionVisual(kind: DashboardQuestionSummary["kind"]): {
  Icon: ComponentType<{ size?: number; className?: string }> | null;
  label: string;
} {
  const examType = resolveExamQuestionTypeFromRaw(kind);
  if (!examType) {
    return {
      Icon: null,
      label: kind,
    };
  }
  return {
    Icon: EXAM_QUESTION_TYPE_ICON[examType] ?? null,
    label: getQuestionTypeLabel(examType),
  };
}

function getQuestionFocusMetric(
  question: DashboardQuestionSummary,
  participantCount: number,
  focusMetric: FocusMetricKey,
): {
  tone: AttentionToneKey;
  label: string;
  value: number;
} {
  if (focusMetric === "missing_rate") {
    const value =
      participantCount > 0
        ? (question.missingCount / participantCount) * 100
        : 0;
    return {
      label: "未作答率",
      value,
      tone: getHighRiskTone(value, 20, 1),
    };
  }

  if (focusMetric === "zero_rate") {
    return {
      label: "零分率",
      value: question.zeroRate,
      tone: getHighRiskTone(question.zeroRate, 30, 10),
    };
  }

  return {
    label: "得分率",
    value: question.scoreRate,
    tone: getLowScoreTone(question.scoreRate),
  };
}

function getLowScoreTone(value: number): AttentionToneKey {
  let tone: AttentionToneKey = "success";

  if (value < 50) {
    tone = "critical";
  } else if (value < 75) {
    tone = "warning";
  }

  return tone;
}

function getHighRiskTone(
  value: number,
  criticalAt: number,
  warningAt: number,
): AttentionToneKey {
  if (value >= criticalAt) return "critical";
  if (value >= warningAt) return "warning";
  return "success";
}

function compareQuestionsByFocusMetric(
  left: DashboardQuestionSummary,
  right: DashboardQuestionSummary,
  focusMetric: FocusMetricKey,
  participantCount: number,
) {
  if (focusMetric === "missing_rate") {
    const leftValue =
      participantCount > 0 ? left.missingCount / participantCount : 0;
    const rightValue =
      participantCount > 0 ? right.missingCount / participantCount : 0;
    return rightValue - leftValue || left.order - right.order;
  }

  if (focusMetric === "zero_rate") {
    return right.zeroRate - left.zeroRate || left.order - right.order;
  }

  return left.scoreRate - right.scoreRate || left.order - right.order;
}

function isObjectiveDetail(
  detail: DashboardQuestionDetail,
): detail is Extract<
  DashboardQuestionDetail,
  { kind: "single_choice" | "multiple_choice" | "true_false" }
> {
  return (
    detail.kind === "single_choice" ||
    detail.kind === "multiple_choice" ||
    detail.kind === "true_false"
  );
}

function isSubjectiveDetail(
  detail: DashboardQuestionDetail,
): detail is Extract<DashboardQuestionDetail, { kind: "short_answer" | "essay" }> {
  return detail.kind === "short_answer" || detail.kind === "essay";
}
