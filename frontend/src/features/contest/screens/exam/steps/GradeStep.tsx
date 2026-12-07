import { useMemo, useState } from "react";
import { ArrowRight } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import GradeAppealStatusTag from "@/features/contest/components/GradeAppealStatusTag";
import { StatusIndicator } from "@/shared/ui/kit";
import { QuestionType, useQuestionTypeLabel } from "@/shared/ui/questionType";
import {
  isAwaitingStaff,
  isOpenAppeal,
  sortAppeals,
} from "@/features/contest/domain/gradeAppeals";
import { useGradeAppeals } from "@/features/contest/hooks/useGradeAppeals";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import type { AdminPanelProps } from "../../../modules/types";
import ContestSubmissionListScreen from "../../ContestSubmissionListScreen";
import ContestWorkbenchScreen from "../../settings/ContestWorkbenchScreen";
import { useGradingData } from "../../settings/grading";
import {
  useOpenStudent,
  useRequestExamStep,
} from "../ExamWorkspaceSlots";
import { SplitDashboardSkeleton } from "../ExamSkeletons";
import { plainPromptPreview } from "./prepare/prepareModel";
import { useResultsData } from "./results/useResultsData";
import {
  buildCodingGradeOverview,
  buildPaperGradeOverview,
  GRADE_BUCKET_STATUS,
  isGradeWorkbenchMode,
  type QuestionBreakdown,
  type QuestionGradeBucket,
} from "./grade/gradeModel";
import styles from "./grade/GradeDashboard.module.scss";

const DASH = "—";
const DONUT_SIZE = 156;
const DONUT_CENTER = DONUT_SIZE / 2;
const DONUT_RADIUS = 60;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

type AppealFilter = "all" | "open" | "staff" | "student" | "closed";

const APPEAL_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatAppealUpdated(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? APPEAL_TIME_FORMAT.format(new Date(ms)) : DASH;
}

const BUCKET_ORDER: QuestionGradeBucket[] = [
  "autoGraded",
  "manualDone",
  "manualPending",
  "disputed",
];

function QuestionStatusDonut({
  breakdown,
  activeBucket,
  onToggleBucket,
}: {
  breakdown: QuestionBreakdown;
  activeBucket: QuestionGradeBucket | "all";
  onToggleBucket: (bucket: QuestionGradeBucket) => void;
}) {
  const { t } = useTranslation("contest");

  const bucketLabels: Record<QuestionGradeBucket, string> = {
    autoGraded: t("examWorkspace.grade.bucketAutoGraded", "自動批改"),
    manualDone: t("examWorkspace.grade.bucketManualDone", "人工已完成"),
    manualPending: t("examWorkspace.grade.bucketManualPending", "待人工批改"),
    disputed: t("examWorkspace.grade.bucketDisputed", "申訴爭議中"),
  };

  const segments = BUCKET_ORDER.reduce<
    Array<{ bucket: QuestionGradeBucket; count: number; dash: number; offset: number }>
  >((acc, bucket) => {
    const prev = acc[acc.length - 1];
    const offset = prev ? prev.offset + prev.dash : 0;
    const count = breakdown[bucket];
    const dash = breakdown.total > 0 ? (count / breakdown.total) * DONUT_CIRCUMFERENCE : 0;
    return [...acc, { bucket, count, dash, offset }];
  }, []);

  const activeCount = activeBucket === "all" ? breakdown.total : breakdown[activeBucket];

  return (
    <div className={styles.donutLayout}>
      <svg
        viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
        className={styles.donutSvg}
        role="img"
        aria-label={t("examWorkspace.grade.donutTitle", "題目批改狀態")}
      >
        <circle
          cx={DONUT_CENTER}
          cy={DONUT_CENTER}
          r={DONUT_RADIUS}
          className={styles.donutTrack}
        />
        {segments
          .filter((seg) => seg.count > 0)
          .map((seg) => (
            <circle
              key={seg.bucket}
              cx={DONUT_CENTER}
              cy={DONUT_CENTER}
              r={DONUT_RADIUS}
              className={styles.donutArc}
              data-bucket={seg.bucket}
              data-status-tone={GRADE_BUCKET_STATUS[seg.bucket].tone}
              data-dimmed={
                activeBucket !== "all" && activeBucket !== seg.bucket ? "true" : undefined
              }
              strokeDasharray={`${seg.dash} ${DONUT_CIRCUMFERENCE}`}
              strokeDashoffset={-seg.offset}
              transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`}
            />
          ))}
        <text x={DONUT_CENTER} y={DONUT_CENTER - 6} className={styles.donutCenterValue}>
          {activeCount}
        </text>
        <text x={DONUT_CENTER} y={DONUT_CENTER + 18} className={styles.donutCenterUnit}>
          {t("examWorkspace.grade.donutUnit", "題")}
        </text>
      </svg>

      <div
        className={styles.donutLegend}
        role="group"
        aria-label={t("examWorkspace.grade.donutTitle", "題目批改狀態")}
      >
        {BUCKET_ORDER.map((bucket) => {
          const count = breakdown[bucket];
          const pct = breakdown.total > 0 ? Math.round((count / breakdown.total) * 100) : 0;
          const pressed = activeBucket === bucket;
          return (
            <button
              key={bucket}
              type="button"
              className={styles.legendRow}
              aria-pressed={pressed}
              disabled={count === 0}
              onClick={() => onToggleBucket(bucket)}
            >
              <span className={styles.legendMain}>
                <span className={styles.legendDot} data-bucket={bucket} data-status-tone={GRADE_BUCKET_STATUS[bucket].tone} aria-hidden="true" />
                <span className={styles.legendLabel}>{bucketLabels[bucket]}</span>
              </span>
              <span className={styles.legendCount}>
                {t("examWorkspace.grade.questionUnitCount", "{{count}} 題", { count })}
              </span>
              <span className={styles.legendPct}>{pct}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GradeHeroIllustration() {
  return (
    <svg viewBox="0 0 64 48" className={styles.heroArt} aria-hidden="true">
      <rect x="10" y="6" width="36" height="36" className={styles.heroPaper} />
      <path d="M18 17 L22 21 L29 14 M33 18 H40 M18 29 L22 33 L29 26 M33 30 H40" />
      <circle cx="48" cy="34" r="8" className={styles.heroAccent} />
      <path d="M44.5 34 L47 36.5 L51.5 32" />
    </svg>
  );
}

function PaperGradeDashboard({
  contest,
  contestId,
}: {
  contest: ContestDetail;
  contestId: string;
}) {
  const { t } = useTranslation("contest");
  const questionKindLabel = useQuestionTypeLabel();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestStep = useRequestExamStep();
  const openStudent = useOpenStudent();
  const grading = useGradingData();
  const { appeals } = useGradeAppeals(contestId, Boolean(contest.resultsPublished));
  const [bucketFilter, setBucketFilter] = useState<QuestionGradeBucket | "all">("all");
  const [appealFilter, setAppealFilter] = useState<AppealFilter>("all");

  const overview = useMemo(
    () => buildPaperGradeOverview(grading.questionProgress, appeals),
    [grading.questionProgress, appeals],
  );
  const sortedAppeals = useMemo(() => sortAppeals(appeals), [appeals]);
  const appealFilterCounts = useMemo(
    () => ({
      all: sortedAppeals.length,
      open: sortedAppeals.filter(isOpenAppeal).length,
      staff: sortedAppeals.filter(isAwaitingStaff).length,
      student: sortedAppeals.filter(
        (appeal) => isOpenAppeal(appeal) && appeal.waiting_for === "student",
      ).length,
      closed: sortedAppeals.filter((appeal) => !isOpenAppeal(appeal)).length,
    }),
    [sortedAppeals],
  );
  const filteredAppeals = useMemo(() => {
    switch (appealFilter) {
      case "all":
        return sortedAppeals;
      case "open":
        return sortedAppeals.filter(isOpenAppeal);
      case "staff":
        return sortedAppeals.filter(isAwaitingStaff);
      case "student":
        return sortedAppeals.filter(
          (appeal) => isOpenAppeal(appeal) && appeal.waiting_for === "student",
        );
      case "closed":
        return sortedAppeals.filter((appeal) => !isOpenAppeal(appeal));
    }
  }, [appealFilter, sortedAppeals]);
  const visibleRows = useMemo(
    () =>
      bucketFilter === "all"
        ? overview.rows
        : overview.rows.filter((row) => row.bucket === bucketFilter),
    [overview.rows, bucketFilter],
  );
  const appealStudentOrder = useMemo(
    () => sortedAppeals.map((appeal) => String(appeal.student_id)),
    [sortedAppeals],
  );

  const view =
    searchParams.get("view") === "appeals" &&
    (contest.resultsPublished || appeals.length > 0)
      ? "appeals"
      : "questions";

  if (grading.loading) {
    return <SplitDashboardSkeleton variant="grade" />;
  }

  const showView = (next: "questions" | "appeals") => {
    setSearchParams(
      (previous) => {
        const nextParams = new URLSearchParams(previous);
        if (next === "appeals") nextParams.set("view", "appeals");
        else nextParams.delete("view");
        return nextParams;
      },
      { replace: true },
    );
  };

  const openWorkbench = (questionId?: string | null, studentId?: string | null) => {
    setSearchParams((previous) => {
      const nextParams = new URLSearchParams(previous);
      nextParams.delete("view");
      nextParams.set("mode", "work");
      if (questionId) nextParams.set("grading_question", questionId);
      else nextParams.delete("grading_question");
      if (studentId) nextParams.set("grading_student", studentId);
      else nextParams.delete("grading_student");
      return nextParams;
    });
  };

  const needsWork = overview.pendingManualAnswers > 0 || overview.awaitingAppeals > 0;
  const heroStatusLabel =
    overview.awaitingAppeals > 0
      ? t("examWorkspace.grade.statusAppeals", "有待處理申訴")
      : overview.manualQuestionCount === 0
        ? t("examWorkspace.grade.statusAutoGraded", "自動判題")
        : overview.pendingManualAnswers > 0
          ? t("examWorkspace.grade.statusInProgress", "批改中")
          : t("examWorkspace.grade.statusDone", "批改完成");

  const heroFigure = grading.loading
    ? DASH
    : overview.completionPercent !== null
      ? `${overview.completionPercent}%`
      : overview.manualQuestionCount === 0
        ? "100%"
        : DASH;

  const heroCaption =
    overview.manualQuestionCount === 0
      ? t(
          "examWorkspace.grade.allAutoGradedCaption",
          "本考卷全數為自動批改題型，無需人工評分",
        )
      : overview.totalManualAnswers === 0
        ? t("examWorkspace.grade.noAnswersCaption", "尚無可批改的學生作答")
        : t("examWorkspace.grade.gradedOfTotal", "已批改 {{graded}} / {{total}} 份人工評分作答", {
            graded: overview.gradedManualAnswers,
            total: overview.totalManualAnswers,
          });

  const primaryActionHint =
    overview.pendingManualAnswers > 0
      ? t("examWorkspace.grade.pendingCaption", "尚有 {{count}} 份待批改", {
          count: overview.pendingManualAnswers,
        })
      : overview.awaitingAppeals > 0
        ? t("examWorkspace.grade.pendingAppealsCount", "待處理申訴 {{count}} 件", {
            count: overview.awaitingAppeals,
          })
        : undefined;

  const toggleBucketFilter = (bucket: QuestionGradeBucket) => {
    setBucketFilter((current) => (current === bucket ? "all" : bucket));
    if (view !== "questions") showView("questions");
  };

  return (
    <div className={styles.page}>
      <div className={styles.splitLayout}>
        <section
          aria-label={t("examWorkspace.grade.progressTitle", "批改進度總覽")}
          className={styles.summaryCell}
        >
          <h2 className={styles.label}>
            {t("examWorkspace.grade.donutTitle", "題目批改狀態")}
          </h2>

          {overview.questionBreakdown.total > 0 ? (
            <QuestionStatusDonut
              breakdown={overview.questionBreakdown}
              activeBucket={bucketFilter}
              onToggleBucket={toggleBucketFilter}
            />
          ) : (
            <p className={styles.mutedText}>
              {t("examWorkspace.grade.noAnswersCaption", "尚無可批改的學生作答")}
            </p>
          )}
        </section>

        <section
          aria-label={t("examWorkspace.grade.heroTitle", "批改")}
          className={styles.hero}
          data-entry="grade"
        >
          <div className={styles.heroBody}>
            <div className={styles.heroTop}>
              <h2 className={styles.heroLabel}>
                <span className={styles.heroStatus}>{heroStatusLabel}</span>
              </h2>
              <GradeHeroIllustration />
            </div>

            <div>
              <p className={styles.heroFigure}>{heroFigure}</p>
              <p className={styles.heroCaption}>{heroCaption}</p>
            </div>
          </div>

          <div className={styles.actionList}>
            {needsWork ? (
              <>
                <button
                  type="button"
                  className={styles.actionRow}
                  onClick={() => requestStep("results")}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {t("examWorkspace.grade.goToResults", "前往成績頁")}
                    </span>
                  </span>
                  <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.actionRow}
                  data-emphasis="primary"
                  onClick={() => openWorkbench(overview.nextPendingQuestionId)}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {overview.gradedManualAnswers === 0
                        ? t("examWorkspace.grade.startGrading", "開始批改")
                        : t("examWorkspace.grade.continueGrading", "繼續批改")}
                    </span>
                    {primaryActionHint && (
                      <span className={styles.actionHint}>{primaryActionHint}</span>
                    )}
                  </span>
                  <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.actionRow}
                  onClick={() => openWorkbench(overview.nextPendingQuestionId)}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {t("examWorkspace.grade.openWorkbench", "進入批改工作台")}
                    </span>
                  </span>
                  <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.actionRow}
                  data-emphasis="primary"
                  onClick={() => requestStep("results")}
                >
                  <span className={styles.actionMain}>
                    <span className={styles.actionTitle}>
                      {t("examWorkspace.grade.goToResults", "前往成績頁")}
                    </span>
                  </span>
                  <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </section>
      </div>

      <section className={styles.panel}>
        <header className={styles.panelHead}>
          {(contest.resultsPublished || appeals.length > 0) ? (
            <div
              className={styles.modes}
              role="group"
              aria-label={t("examWorkspace.grade.heroTitle", "批改")}
            >
              <button
                type="button"
                aria-pressed={view === "questions"}
                onClick={() => showView("questions")}
              >
                {t("examWorkspace.grade.viewQuestions", "各題批改進度")}
              </button>
              <button
                type="button"
                aria-pressed={view === "appeals"}
                onClick={() => showView("appeals")}
              >
                {t("examWorkspace.grade.viewAppeals", "成績申訴")}
                {overview.awaitingAppeals > 0 ? ` (${overview.awaitingAppeals})` : ""}
              </button>
            </div>
          ) : (
            <h2>{t("examWorkspace.grade.viewQuestions", "各題批改進度")}</h2>
          )}
          {view === "questions" && bucketFilter !== "all" && (
            <button
              type="button"
              className={`${styles.filterChipReset} ${styles.panelHeadEnd}`}
              onClick={() => setBucketFilter("all")}
            >
              {t("examWorkspace.grade.clearFilter", "顯示全部")}
            </button>
          )}
        </header>

        <div
          className={
            (view === "questions" && visibleRows.length > 0) ||
            (view === "appeals" && sortedAppeals.length > 0)
              ? styles.panelBodyFlush
              : styles.panelBody
          }
        >
          {view === "questions" ? (
            visibleRows.length > 0 ? (
              <div className={styles.questionCardGrid}>
                {visibleRows.map((row) => {
                  const statusLabel =
                    row.bucket === "disputed"
                      ? t("examWorkspace.grade.statusDisputedShort", "申訴 {{count}}", {
                          count: row.awaitingAppeals,
                        })
                      : row.bucket === "manualPending"
                        ? t("examWorkspace.grade.questionPending", "待改 {{count}}", {
                            count: row.pendingCount,
                          })
                        : row.bucket === "autoGraded"
                          ? t("examWorkspace.grade.autoGradedBadge", "自動批改")
                          : t("examWorkspace.grade.statusDoneShort", "已完成");

                  return (
                    <button
                      key={row.questionId}
                      type="button"
                      className={styles.questionCard}
                      onClick={() => openWorkbench(row.questionId)}
                    >
                      <div className={styles.cardHead}>
                        <span className={styles.cardHeadLeft}>
                          <span className={styles.cardIndex}>{row.label}.</span>
                          <span className={styles.cardType}>
                            <QuestionType type={row.questionType} display="label" />
                          </span>
                        </span>
                        <StatusIndicator {...GRADE_BUCKET_STATUS[row.bucket]}>{statusLabel}</StatusIndicator>
                      </div>

                      <p className={styles.cardPrompt}>
                        {row.promptPreview ||
                          questionKindLabel(row.questionType)}
                      </p>

                      <div className={styles.cardFoot}>
                        <span className={styles.cardTrack} aria-hidden="true">
                          <span
                            className={styles.cardFill}
                            data-bucket={row.bucket}
                            data-status-tone={GRADE_BUCKET_STATUS[row.bucket].tone}
                            style={{ width: `${row.progressPercent}%` }}
                          />
                        </span>
                        <div className={styles.cardMeta}>
                          <span>{`${row.gradedCount} / ${row.totalAnswers}`}</span>
                          <span className={styles.cardPoints}>
                            {t("examWorkspace.grade.questionPoints", "{{score}} 分", {
                              score: formatScoreCompact(row.maxScore),
                            })}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className={styles.mutedText}>
                {overview.rows.length > 0
                  ? t("examWorkspace.grade.emptyFilteredQuestions", "此狀態目前沒有題目")
                  : t("examWorkspace.grade.noAnswersCaption", "尚無可批改的學生作答")}
              </p>
            )
          ) : sortedAppeals.length > 0 ? (
            <>
              <div
                className={styles.appealToolbar}
                role="group"
                aria-label={t("examWorkspace.grade.viewAppeals", "成績申訴")}
              >
                {(["all", "open", "staff", "student", "closed"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={styles.appealFilterBtn}
                    aria-pressed={appealFilter === key}
                    onClick={() => setAppealFilter(key)}
                  >
                    {t(`examWorkspace.grade.appealFilters.${key}`, key)} ({appealFilterCounts[key]})
                  </button>
                ))}
              </div>

              {filteredAppeals.length > 0 ? (
                <div className={styles.appealTableWrap}>
                  <table className={styles.appealTable}>
                    <thead>
                      <tr>
                        <th>{t("examWorkspace.grade.appealColumns.student", "考生")}</th>
                        <th>{t("examWorkspace.grade.appealColumns.question", "題目")}</th>
                        <th>{t("examWorkspace.grade.appealColumns.status", "爭議狀態")}</th>
                        <th>{t("examWorkspace.grade.appealColumns.updated", "最後更新")}</th>
                        <th className={styles.appealColAction}>
                          {t("examWorkspace.grade.appealColumns.action", "操作")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAppeals.map((appeal) => {
                        const label = appeal.question_label || String(appeal.question_order + 1);
                        return (
                          <tr key={appeal.id}>
                            <td>
                              <button
                                type="button"
                                className={styles.studentLink}
                                onClick={() =>
                                  openStudent?.(String(appeal.student_id), appealStudentOrder)
                                }
                              >
                                {appeal.student_username}
                              </button>
                            </td>
                            <td>
                              <span className={styles.appealQuestionCell}>
                                <span className={styles.appealQuestionLabel}>{label}.</span>
                                <span className={styles.appealQuestionPrompt}>
                                  {plainPromptPreview(appeal.question_prompt)}
                                </span>
                              </span>
                            </td>
                            <td>
                              <GradeAppealStatusTag appeal={appeal} />
                            </td>
                            <td>
                              <span className={styles.appealUpdated}>
                                {formatAppealUpdated(appeal.last_message_at)}
                              </span>
                            </td>
                            <td className={styles.appealColAction}>
                              <button
                                type="button"
                                className={styles.appealInlineAction}
                                onClick={() =>
                                  openWorkbench(appeal.question_id, String(appeal.student_id))
                                }
                              >
                                {t("examWorkspace.grade.reviewAppeal", "前往改分")}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={styles.appealEmpty}>
                  {t("examWorkspace.grade.emptyFilteredAppeals", "此篩選條件目前沒有申訴案件")}
                </p>
              )}
            </>
          ) : (
            <p className={styles.mutedText}>
              {t("examWorkspace.grade.noAppeals", "目前沒有成績申訴")}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function CodingGradeDashboard({ contest }: { contest: ContestDetail }) {
  const { t } = useTranslation("contest");
  const requestStep = useRequestExamStep();
  const results = useResultsData(contest);
  const overview = useMemo(() => buildCodingGradeOverview(results.data), [results.data]);

  if (results.loading) {
    return <SplitDashboardSkeleton variant="grade" />;
  }

  return (
    <div className={styles.page}>
      <div className={styles.splitLayout}>
        <section
          aria-label={t("examWorkspace.grade.codingOverviewTitle", "判題與解題概況")}
          className={styles.summaryCell}
        >
          <h2 className={styles.label}>
            {t("examWorkspace.grade.codingOverviewTitle", "判題與解題概況")}
          </h2>

          <div className={styles.summaryStats}>
            <span className={styles.summaryStat}>
              {t("examWorkspace.grade.solvedStudentsCount", "有提交考生 {{count}} 人", {
                count: overview.submittedStudents,
              })}
            </span>
          </div>

          {overview.problems.length > 0 ? (
            <div className={styles.miniBarList}>
              {overview.problems.slice(0, 8).map((problem) => (
                <div
                  key={problem.id}
                  className={`${styles.miniBarRow} ${styles.miniBarRowStatic}`}
                >
                  <span className={styles.miniBarLabel}>
                    <span className={styles.miniBarIndex}>{problem.label}.</span>
                    <span className={styles.miniBarPrompt}>{problem.title}</span>
                  </span>
                  <span className={styles.miniTrack} aria-hidden="true">
                    <span
                      className={styles.miniFill}
                      data-complete={problem.acRate === 100 || undefined}
                      style={{ width: `${problem.acRate ?? 0}%` }}
                    />
                  </span>
                  <span className={styles.miniRatio}>
                    {problem.attemptedCount > 0
                      ? t("examWorkspace.grade.problemAcRatio", "{{ac}} / {{total}} AC", {
                          ac: problem.acCount,
                          total: problem.attemptedCount,
                        })
                      : DASH}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.mutedText}>
              {t("examWorkspace.grade.noAnswersCaption", "尚無可批改的學生作答")}
            </p>
          )}
        </section>

        <section
          aria-label={t("examWorkspace.grade.heroTitle", "批改")}
          className={styles.hero}
          data-entry="grade"
        >
          <div className={styles.heroBody}>
            <div className={styles.heroTop}>
              <h2 className={styles.heroLabel}>
                <span className={styles.heroStatus}>
                  {t("examWorkspace.grade.statusAutoGraded", "自動判題")}
                </span>
              </h2>
              <GradeHeroIllustration />
            </div>

            <div>
              <p className={styles.heroFigure}>
                {results.loading ? DASH : overview.totalSubmissions}
              </p>
              <p className={styles.heroCaption}>
                {t("examWorkspace.grade.totalSubmissionsCaption", "累計提交")}
              </p>
            </div>
          </div>

          <div className={styles.actionList} data-cols="1">
            <button
              type="button"
              className={styles.actionRow}
              data-emphasis={contest.resultsPublished ? undefined : "primary"}
              onClick={() => requestStep("results")}
            >
              <span className={styles.actionMain}>
                <span className={styles.actionTitle}>
                  {t("examWorkspace.grade.goToResults", "前往成績頁")}
                </span>
              </span>
              <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      <section className={styles.panel}>
        <div className={styles.submissionsWrap}>
          <ContestSubmissionListScreen embedded />
        </div>
      </section>
    </div>
  );
}

export default function GradeStep(props: AdminPanelProps) {
  const [searchParams] = useSearchParams();

  if (!props.contest) return null;

  if (isGradeWorkbenchMode(searchParams, props.contest.contestType)) {
    return <ContestWorkbenchScreen {...props} workspaceMode="grade" />;
  }

  if (props.contest.contestType === "coding") {
    return <CodingGradeDashboard contest={props.contest} />;
  }

  return <PaperGradeDashboard contest={props.contest} contestId={props.contestId} />;
}
