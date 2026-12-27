import { ConfirmDialog } from "@/shared/ui/kit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Menu, type MenuItem } from "@popcornt/ui";
import { ErrorFilled, InformationFilled as Information, WarningAltFilled as WarningAlt } from "@popcornt/ui";
import { MachineLearningModel } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import { useCopilotModels } from "@copilot";
import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories/examPaper.repository";
import { useContest } from "@/features/contest/contexts";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import AnswerDisplay from "@/features/contest/components/exam/AnswerDisplay";
import ExamQuestionPrompt from "@/features/contest/components/exam/ExamQuestionPrompt";
import { MODEL_NOTICE_I18N_KEY, modelAvailabilityNotice } from "@/shared/ai/modelAvailabilityNotice";
import { EmptyState } from "@/shared/ui/EmptyState";
import { useGradingData } from "./grading/useGradingData";
import { isSubjectiveType } from "./grading/gradingTypes";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import ScorePolicyMenu from "./grading/components/ScorePolicyMenu";
import { useBatchGrading } from "./grading/batchGrading/useBatchGrading";
import { BatchGradingFilesModal } from "./grading/batchGrading/BatchGradingFilesModal";
import { BatchGradingQuestionNotice } from "./grading/batchGrading/BatchGradingQuestionNotice";
import type { BatchQuestionFiles } from "./grading/batchGrading/batchGradingApi";
import { BATCH_ACTIVE_STATUSES, selectBatchQuestions } from "./grading/batchGrading/batchGradingModel";
import { buildWorkbenchUnits, type GradingWorkbenchUnit } from "./grading/workbench/gradingWorkbenchModel";

import { useAiGradingDrafts } from "./grading/workbench/useAiGradingDrafts";
import { useWorkbenchGrading } from "./grading/workbench/useWorkbenchGrading";
import { useWorkbenchRows } from "./grading/workbench/useWorkbenchRows";
import { WorkbenchFilters, WorkbenchQuickFilters } from "./grading/workbench/WorkbenchFilters";
import { useQuestionSuggestions } from "./grading/workbench/useQuestionSuggestions";
import {
  buildStudentRows,
  resolveAnswerSource,
} from "./grading/workbench/workbenchRowModel";
import { computeQuestionStats } from "./grading/workbench/workbenchStatsModel";
import { WorkbenchStudentRow } from "./grading/workbench/WorkbenchStudentRow";
import { GradingQuestionRail, type GradingRailUnit } from "./grading/workbench/GradingQuestionRail";
import { WorkbenchAiModal, type AiMode, type AiRange } from "./grading/workbench/WorkbenchAiModal";
import styles from "./grading/workbench/GradingWorkbench.module.scss";

import { Button, TabList, useTabPanels, Notice, Spinner } from "@/shared/ui/kit";
import { useGradeAppeals } from "@/features/contest/hooks/useGradeAppeals";
import { isAwaitingStaff } from "@/features/contest/domain/gradeAppeals";
import GradeAppealDialog from "@/features/contest/components/GradeAppealDialog";

type AiScope = "exam" | "question";

type GradingScreenProps = {
  registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void;
};

export default function ContestGradingWorkbenchScreen({
  registerBeforeLeave,
}: GradingScreenProps = {}) {
  const { t } = useTranslation("contest");
  const questionKindLabel = useQuestionTypeLabel();
  const { t: tChatbot } = useTranslation("chatbot");
  const { contest } = useContest();
  const [params, setParams] = useSearchParams();
  const data = useGradingData();
  const contestId = contest?.id ?? "";
  const resultsPublished = contest?.resultsPublished ?? false;
  const { appeals, updateAppeal } = useGradeAppeals(contestId, resultsPublished);
  const [retry, setRetry] = useState(0);
  const request = useMemo(() => ({ contestId, retry }), [contestId, retry]);
  const [response, setResponse] = useState<{ request: typeof request; paper?: ExamPaper; error?: string }>();
  const paper = response?.request === request ? response.paper ?? null : null;
  const paperError = response?.request === request ? response.error : undefined;
  const error = paperError ?? (data.error ? t("paperExamProblems.loadFailed") : null);
  // The workspace keeps the answers and the question in one panel, a tab apart.
  const [paneTab, setPaneTab] = useState<"answers" | "question">("answers");
  const { listProps, panelProps } = useTabPanels(paneTab, "persistent");
  const expanded = params.get("grading_student");
  const [aiScope, setAiScope] = useState<AiScope | null>(null);
  const [filesState, setFilesState] = useState<{ open: boolean; files?: BatchQuestionFiles; error?: string }>({ open: false });
  const [revertOpen, setRevertOpen] = useState(false);
  const { models, status: modelStatus, error: modelError } = useCopilotModels();
  const modelNotice = modelAvailabilityNotice({ status: modelStatus, models, error: modelError });
  const queryClient = useQueryClient();
  const invalidateProgress = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["exam-dashboard-summary", contestId] }),
    [queryClient, contestId],
  );
  const reloadAnswers = data.reloadAnswers;
  const [appealRevision, setAppealRevision] = useState(0);
  const reloadGrading = useCallback(async () => {
    const [rows] = await Promise.all([reloadAnswers("fresh"), invalidateProgress()]);
    setAppealRevision((value) => value + 1);
    return rows;
  }, [reloadAnswers, invalidateProgress]);
  const batch = useBatchGrading(contestId, data.answers, {
    resultsPublished,
    reloadAnswers: reloadGrading,
  });

  useEffect(() => {
    let active = true;
    if (request.contestId)
      getExamPaper(request.contestId)
        .then((next) => active && setResponse({ request, paper: next }))
        .catch((err: unknown) => active && setResponse({ request, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      active = false;
    };
  }, [request]);

  const units = useMemo(() => (paper ? buildWorkbenchUnits(paper) : []), [paper]);
  const labels = useMemo(() => buildPaperQuestionLabels(paper?.questions ?? []), [paper]);
  const unit = units.find((item) => item.questions.some((q) => q.id === params.get("grading_question"))) ?? units[0];
  const unitIds = useMemo(() => new Set(unit?.questions.map((q) => q.id)), [unit]);
  const aiDrafts = useAiGradingDrafts(contestId, batch.sessionId,
    batch.units.find((item) => item.question_ids.some((id) => unitIds.has(id))));
  const isGroup = (unit?.questions.length ?? 0) > 1;
  const objective = unit ? unit.questions.every((q) => !isSubjectiveType(q.questionType)) : false;
  const maxScore =
    unit?.questions.reduce(
      (sum, q) => sum + (data.answers.find((row) => row.questionId === q.id)?.effectiveMaxScore ?? q.score),
      0,
    ) ?? 0;
  const unitAnswers = useMemo(
    () => data.answers.filter((row) => unitIds.has(row.questionId)),
    [data.answers, unitIds],
  );
  const suggestions = useQuestionSuggestions(
    contestId,
    unit && !isGroup && !objective ? unit.questions[0].id : null,
    unitAnswers,
  );
  const ctx = useMemo(
    () => ({ suggestions: suggestions.suggestions }),
    [suggestions.suggestions],
  );
  const allRows = useMemo(() => (unit ? buildStudentRows(unit, data.answers, ctx, data.students) : []), [ctx, data.answers, data.students, unit]);
  const stats = computeQuestionStats(allRows);
  const rows = useWorkbenchRows(allRows, maxScore, appeals, unitIds);
  const { unitAppeals, displayedRows, sourceFilter, setSourceFilter } = rows;
  const unitStates = batch.questions.filter((state) => unitIds.has(state.questionId));
  const batchQuestions = useMemo(() => selectBatchQuestions(data.answers), [data.answers]);
  const examSummary = {
    questions: batchQuestions.filter((q) => q.ungradedRows.length > 0).length,
    answers: batchQuestions.reduce((sum, q) => sum + q.ungradedRows.length, 0),
  };
  const examRunning = batch.questions.some((state) => BATCH_ACTIVE_STATUSES.includes(state.status));
  // A group's sub-questions run as one job, so one notice speaks for the unit.
  const noticeState = unitStates.find((state) => BATCH_ACTIVE_STATUSES.includes(state.status)) ?? unitStates[0];
  const unitRunning = unitStates.some((state) => BATCH_ACTIVE_STATUSES.includes(state.status)) || suggestions.running;
  const aiBlocked = resultsPublished || Boolean(modelNotice?.blocking);

  const openRow = (studentId: string | null, target?: GradingWorkbenchUnit) => {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (target) next.set("grading_question", target.questions[0].id);
      if (studentId) next.set("grading_student", studentId);
      else next.delete("grading_student");
      return next;
    }, { replace: true });
  };

  const {
    drafts, onDraftChange, primary, secondary, adoptAll, saving, run, suggestionScores,
    pendingCount, ungrade, ungradeTarget, setUngradeTarget,
  } = useWorkbenchGrading({
    contestId, gradeAnswer: data.gradeAnswer, suggestions, aiScores: aiDrafts.scores,
    unitAnswers, displayedRows, openRow, registerBeforeLeave, reloadGrading, invalidateProgress,
  });

  const startAi = async ({
    mode,
    range,
    modelId,
    newSession,
  }: {
    mode: AiMode;
    range: AiRange;
    modelId?: string;
    newSession: boolean;
  }) => {
    if (!unit) return;
    if (aiScope === "exam") {
      if (!batch.sessionId || newSession) return batch.start(modelId);
      return batch.startQuestion(
        batchQuestions.filter((q) => q.ungradedRows.length > 0).map((q) => q.questionId),
        modelId,
      );
    }
    if (mode === "suggest") {
      const targets =
        range === "ungraded"
          ? unitAnswers.filter((row) => row.score === null)
          : unitAnswers.filter((row) => resolveAnswerSource(row, ctx) !== "manual");
      return suggestions.start(targets, modelId);
    }
    const questionIds = unit.questions.map((q) => q.id);
    if (range === "ungraded") {
      return newSession
        ? batch.startQuestion(questionIds, modelId, { newSession: true })
        : batch.startQuestion(questionIds, modelId);
    }
    const revertable = unitAnswers.filter((row) => batch.aiWrittenAnswerIds.has(row.id)).length;
    const ungraded = unitAnswers.filter((row) => row.score === null).length;
    if (revertable + ungraded === 0) {
      throw new Error(t("workbench.nothingToRegrade", "這題沒有 AI 寫入的分數可以重改"));
    }
    if (!batch.sessionId) return batch.startQuestion(questionIds, modelId);
    return batch.regradeQuestion(questionIds[0], undefined, modelId);
  };

  // Progress depends on saved grades, not local edits, filters or pending suggestions.
  const progressByUnit = useMemo(() => units.map((item) => {
    const answers = item.questions.flatMap((q) => data.answersByQuestion.get(q.id) ?? []);
    const students = buildStudentRows(item, answers, { suggestions: {} }, data.students);
    return computeQuestionStats(students);
  }), [units, data.answersByQuestion, data.students]);

  const gradingUnits: GradingRailUnit[] = units.map((item, index) => {
    const { graded, total } = progressByUnit[index];
    const states = batch.questions.filter((state) => item.questions.some((q) => q.id === state.questionId));
    const aiStatus = states.some((state) => state.status === "running" || state.status === "awaiting-approval")
      ? "running"
      : states.some((state) => state.status === "queued")
        ? "queued"
        : states.some((state) => state.status === "failed")
          ? "failed"
          : undefined;
    return {
      id: item.id,
      number: item.label,
      title: item.title,
      graded,
      total,
      aiStatus,
      appealsAwaiting: appeals.filter((appeal) =>
        isAwaitingStaff(appeal) && item.questions.some((q) => q.id === appeal.question_id),
      ).length,
    };
  });

  const showExamAiAction = !aiBlocked && (examSummary.answers > 0 || examRunning);
  const headerActions = showExamAiAction ? (
    <Button disabled={!unit || !!error || examRunning || examSummary.answers === 0} onClick={() => setAiScope("exam")}>
      {t("examWorkspace.grade.aiRemaining", { count: examSummary.answers })}
    </Button>
  ) : null;

  if (error)
    return (
      <div className={styles.empty}>
        {headerActions}
        <Notice tone="danger" title={error} />
        <Button onClick={() => { data.refreshData(); setRetry(n => n + 1); }}>{t("workbench.retry", "重新載入")}</Button>
      </div>
    );
  if (data.loading || !paper)
    return (
      <div className={styles.empty}>
        {headerActions}
        <Spinner label={t("grading.loading", "載入批改資料...")} />
      </div>
    );
  if (!unit)
    return (
      <div className={styles.empty}>
        {headerActions}
        <EmptyState title={t("grading.noAnswers", "尚無作答資料")} />
      </div>
    );

  const ungradedCount = unitAnswers.filter((row) => row.score === null).length;
  const regradeCount = unitAnswers.filter((row) => !["manual", "auto"].includes(resolveAnswerSource(row, ctx))).length;
  const expandedRow = displayedRows.find((row) => row.studentId === expanded);
  const firstState = unitStates.find((state) => state.runId);
  // AI actions share the header's one overflow menu (with the score policies on single questions).
  const hasAiMenu = !objective && Boolean(firstState);
  const aiRubricItems: MenuItem[] = hasAiMenu
    ? [
        {
          key: "rubric",
          label: t("workbench.rubric", "AI 評分標準"),
          onSelect: async () => {
            if (!firstState) return;
            setFilesState({ open: true });
            try {
              setFilesState({ open: true, files: await batch.loadQuestionFiles(firstState.questionId) });
            } catch (err) {
              setFilesState({ open: true, error: err instanceof Error ? err.message : String(err) });
            }
          },
        },
      ]
    : [];
  const aiRevertItems: MenuItem[] = hasAiMenu
    ? [{
        key: "revert",
        danger: true,
        separated: true,
        disabled: unitRunning,
        label: t("workbench.revert", "撤回此題 AI 分數"),
        onSelect: () => setRevertOpen(true),
      }]
    : [];
  const aiMenuItems = [...aiRubricItems, ...aiRevertItems];

  const selectUnit = (target: GradingWorkbenchUnit) => {
    openRow(null, target);
    rows.resetUnitFilters();
  };

  const primaryType = unit.questions[0]?.questionType;
  const disputedCount = Math.min(unitAppeals.disputedCount, stats.total);
  const cleanGradedCount = Math.max(0, stats.graded - disputedCount);
  const cleanPercent = stats.total > 0 ? (cleanGradedCount / stats.total) * 100 : 0;
  const disputedPercent = stats.total > 0 ? (disputedCount / stats.total) * 100 : 0;
  const statusProgressLabel =
    unitAppeals.openCount > 0
      ? t("examWorkspace.grade.statusBarWithAppeals", "已批改 {{graded}} / {{total}}，申訴 {{appeals}}", {
          graded: stats.graded,
          total: stats.total,
          appeals: unitAppeals.openCount,
        })
      : t("examWorkspace.grade.statusBar", "已批改 {{graded}} / {{total}}", {
          graded: stats.graded,
          total: stats.total,
        });

  const unitAnswersSection = (
    <section className={styles.list} aria-label={t("workbench.answers", "作答")}>
      <div className={styles.listHead} aria-hidden="true">
        <span>{t("workbench.student", "學生")}</span>
        <span>{t("workbench.scoreLabel", "分數")}</span>
        <span>{objective ? t("workbench.answer", "作答") : t("workbench.comment", "評語")}</span>
        <span>{t("workbench.statusHeader", "狀態")}</span>
      </div>
      {displayedRows.map((row) => {
        const appeal = unitAppeals.byStudent.get(row.studentId);
        return (
          <WorkbenchStudentRow
            key={row.studentId}
            appeal={appeal}
            appealPanel={
              appeal && (
                <GradeAppealDialog
                  inline
                  managing
                  showContext={false}
                  contestId={contestId}
                  appealId={appeal.id}
                  refreshKey={appealRevision}
                  onClose={() => openRow(null)}
                  onChanged={updateAppeal}
                />
              )
            }
            row={row}
            questions={unit.questions}
            labels={labels}
            maxScore={maxScore}
            expanded={expanded === row.studentId}
            drafts={drafts}
            suggestionScores={suggestionScores}
            aiDraftScores={aiDrafts.scores}
            busy={saving}
            aiRunning={unitRunning}
            onToggle={() => openRow(expanded === row.studentId ? null : row.studentId)}
            onDraftChange={onDraftChange}
            onUngrade={setUngradeTarget}
            onPrimary={() => void primary(row)}
            onSecondary={() => secondary(row)}
          />
        );
      })}
      {!displayedRows.length && (
        <EmptyState title={t("grading.noMatchingStudents", "沒有符合搜尋條件的學生")} compact />
      )}
    </section>
  );

  const policies = new Map(data.questionProgress.map((q) => [q.questionId, q.scorePolicy]));
  const unitPolicyActions = (
    <>
      {isGroup && aiMenuItems.length > 0 && (
        <Menu label={t("workbench.aiMenu", "AI 操作")} items={aiMenuItems} align="end" />
      )}
      {!isGroup && (
        <ScorePolicyMenu
          leadingItems={aiRubricItems}
          trailingItems={aiRevertItems}
          menuLabel={aiMenuItems.length ? t("workbench.moreActions", "更多操作") : undefined}
          questionId={unit.questions[0].id}
          questionIndex={unit.questions[0].order + 1}
          questionLabel={labels.get(unit.questions[0].id)?.label}
          currentPolicy={policies.get(unit.questions[0].id) ?? unit.questions[0].scorePolicy ?? "normal"}
          allQuestions={(paper.questions ?? []).map((q) => ({
            id: q.id,
            order: q.order,
            questionLabel: labels.get(q.id)?.label,
            prompt: q.prompt,
            score: q.score,
            questionType: q.questionType,
            scorePolicy: policies.get(q.id) ?? q.scorePolicy,
          }))}
          onPolicyChanged={() => { data.refreshData(); void invalidateProgress(); }}
          impactContext={{
            questions: data.questionProgress,
            studentIds: data.students.map((student) => student.studentId),
            answersByStudent: data.answersByStudent,
          }}
        />
      )}
    </>
  );

  const onWorkbenchKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (
      paneTab === "answers" && expandedRow &&
      !saving &&
      !ungradeTarget &&
      !event.nativeEvent.isComposing &&
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey)
    ) {
      event.preventDefault();
      void primary(expandedRow);
    }
  };

  const aiNotices = (
    <>
      {(batch.error || suggestions.error || aiDrafts.error) && (
        <div className={styles.noticeBar} data-tone="error" role="alert">
          <ErrorFilled size={16} aria-hidden="true" />
          <span>{batch.error ?? suggestions.error ?? aiDrafts.error ?? ""}</span>
        </div>
      )}
      {noticeState && <BatchGradingQuestionNotice state={noticeState} />}
      {suggestions.running && (
        <div className={styles.noticeBar} data-tone="info" role="status">
          <Information size={16} aria-hidden="true" />
          <span>{t("workbench.suggesting", "AI 正在產生建議")}</span>
        </div>
      )}
    </>
  );
  return (
    <div
      className={styles.root}
      data-workspace
    >
      <GradingQuestionRail
        title={t("examWorkspace.sidebar.gradeList", "批改列表")}
        units={gradingUnits}
        activeId={unit.id}
        disabled={saving}
        onSelect={(id) => {
          const target = units.find((item) => item.id === id);
          if (target) selectUnit(target);
        }}
      />
      <main className={styles.answersPane} onKeyDown={onWorkbenchKeyDown}>
        <header className={styles.answersHead}>
          <div className={styles.answersHeadLeft}>
            <TabList<typeof paneTab>
              {...listProps}
              className={styles.paneTabs}
              variant="underline"
              label={t("examWorkspace.grade.paneTabs", "批改檢視")}
              tabs={[
                { key: "answers", label: t("examWorkspace.grade.studentAnswersTitle", "學生作答") },
                { key: "question", label: t("examWorkspace.grade.questionPaneTitle", "題目與詳解") },
              ]}
              onSelect={setPaneTab}
            />
          </div>
          <div className={styles.headerActions}>
            {unitPolicyActions}
            {headerActions}
            {paneTab === "answers" && (
              <WorkbenchQuickFilters rows={rows} objective={objective} ungradedCount={ungradedCount} />
            )}
          </div>
        </header>

        {/* Both panels stay mounted so a look at the key keeps whatever the teacher was typing. */}
        <div {...panelProps("answers")} className={styles.paneBody}>
            {aiNotices}
            {rows.filtersOpen && (
              <WorkbenchFilters rows={rows} objective={objective} total={allRows.length} pendingCount={pendingCount} />
            )}
            {pendingCount > 0 && (
              <div className={styles.suggestionBar} role="status">
                <span>{t("workbench.pending", "AI 建議 {{count}} 份待審查", { count: pendingCount })}</span>
                <Button
                  kind="ghost"
                  size="sm"
                  onClick={() => setSourceFilter(sourceFilter === "suggestion" ? "all" : "suggestion")}
                >
                  {sourceFilter === "suggestion" ? t("workbench.showAll", "顯示全部") : t("workbench.onlyPending", "只看待審")}
                </Button>
                <Button kind="ghost" size="sm" disabled={saving} onClick={() => void adoptAll()}>
                  {t("workbench.adoptAll", "全部採用")}
                </Button>
              </div>
            )}
            {unitAnswersSection}
          </div>
          <div {...panelProps("question")} className={styles.paneBody}>
            <div className={styles.gradingStatus}>
              <div className={styles.statusMeta}>
                <span className={styles.statusType}>
                  {objective
                    ? t("workbench.autoGraded", "自動批改")
                    : primaryType
                      ? questionKindLabel(primaryType)
                      : unit.label}
                  {" · "}
                  {t("workbench.points", "{{count}} 分", { count: maxScore })}
                </span>
                <span className={styles.statusProgress}>
                  {stats.graded} / {stats.total}
                </span>
              </div>
              <span
                className={styles.statusTrack}
                role="progressbar"
                aria-label={statusProgressLabel}
                aria-valuemin={0}
                aria-valuemax={stats.total}
                aria-valuenow={stats.graded}
                title={statusProgressLabel}
              >
                <span
                  className={styles.statusFill}
                  data-complete={(stats.total > 0 && stats.graded >= stats.total && disputedCount === 0) || undefined}
                  style={{ width: `${cleanPercent}%` }}
                />
                {disputedCount > 0 && (
                  <span
                    className={styles.statusAppealFill}
                    style={{ width: `${disputedPercent}%` }}
                  />
                )}
              </span>

              {!objective && (!aiBlocked || modelNotice) && (
                <div className={styles.aiQuietRow}>
                  {!aiBlocked ? (
                    <Button
                      kind="secondary"
                      size="sm"
                      disabled={unitRunning || examRunning}
                      onClick={() => setAiScope("question")}
                    >
                      <MachineLearningModel size={14} aria-hidden="true" />
                      <span>
                        {unitRunning ? t("workbench.aiRunningShort", "AI 批改中…") : t("workbench.questionAi", "AI 批改這題")}
                      </span>
                    </Button>
                  ) : modelNotice ? (
                    <p className={styles.aiMutedNotice} role="status">
                      <WarningAlt size={14} aria-hidden="true" />
                      <span>{tChatbot(MODEL_NOTICE_I18N_KEY[modelNotice.kind])}</span>
                    </p>
                  ) : null}
                </div>
              )}
              {aiNotices}
            </div>

            <div className={styles.contextBody}>
              {unit.sharedStem && (
                <section className={styles.contextQuestion}>
                  <span className={styles.contextSectionLabel}>
                    {t("examWorkspace.grade.sharedStemHeading", "題組說明")}
                  </span>
                  <ExamQuestionPrompt content={unit.sharedStem} emptyText="—" compact />
                </section>
              )}
              {unit.questions.map((question) => (
                <section key={question.id} className={styles.contextQuestion}>
                  {isGroup && (
                    <span className={styles.contextSectionLabel}>
                      {`${labels.get(question.id)?.label ?? ""} · ${t("workbench.points", "{{count}} 分", { count: question.score })}`}
                    </span>
                  )}
                  <ExamQuestionPrompt content={question.prompt} emptyText="—" compact />
                  <div className={styles.contextKey}>
                    <AnswerDisplay
                      questionType={question.questionType}
                      answerFormat={question.answerFormat}
                      showAnswerContent={false}
                      answerContent={{}}
                      options={question.options}
                      correctAnswer={question.correctAnswer}
                      explanation={question.explanation}
                      referenceAnswerDocument={question.referenceAnswerDocument}
                      explanationDocument={question.explanationDocument}
                    />
                  </div>
                </section>
              ))}
            </div>
          </div>
      </main>
      <WorkbenchAiModal
        open={aiScope !== null}
        scope={aiScope ?? "question"}
        title={
          aiScope === "exam"
            ? t("workbench.examAi", "AI 批改整份考卷")
            : t("workbench.questionAiTitle", "AI 批改 {{number}}.", { number: unit.label })
        }
        examSummary={examSummary}
        ungradedCount={ungradedCount}
        regradeCount={regradeCount}
        suggestAvailable={!isGroup}
        hasSession={Boolean(batch.sessionId)}
        onClose={() => setAiScope(null)}
        onConfirm={startAi}
      />
      {firstState && (
        <BatchGradingFilesModal
          open={filesState.open}
          state={firstState}
          files={filesState.files}
          error={filesState.error}
          onClose={() => setFilesState({ open: false })}
        />
      )}
      {ungradeTarget && (
        <ConfirmDialog
          open
          danger
          title={t("workbench.ungradeTitle", "撤回 {{name}} 第 {{label}} 題的評分？", {
            name: ungradeTarget.studentDisplayName || ungradeTarget.studentUsername,
            label: labels.get(ungradeTarget.questionId)?.label,
          })}
          confirmLabel={t("workbench.ungradeConfirm", "確認撤回")}
          cancelLabel={t("grading.batch.cancel")}
          onCancel={() => setUngradeTarget(null)}
          onConfirm={ungrade}
          body={<p>{t("workbench.ungradeBody", "將清除這筆作答的分數、評語和未儲存的修改，並改回未批改。學生作答會保留。")}</p>}
        />
      )}
      <ConfirmDialog
        open={revertOpen}
        danger
        title={t("grading.batch.revertTitle", { label: t("workbench.questionNumber", "{{number}}.", { number: unit.label }) })}
        confirmLabel={t("grading.batch.revertConfirm")}
        cancelLabel={t("grading.batch.cancel")}
        onCancel={() => setRevertOpen(false)}
        onConfirm={async () => {
          setRevertOpen(false);
          await run(async () => {
            for (const state of unitStates.filter((item) => item.runId)) await batch.revertQuestion(state.questionId);
          });
        }}
        body={<p>{t("grading.batch.revertBody")}</p>}
      />
    </div>
  );
}
