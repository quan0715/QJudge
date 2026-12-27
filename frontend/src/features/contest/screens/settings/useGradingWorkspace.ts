import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCopilotModels } from "@copilot";
import type { ExamPaper } from "@/core/entities/contest.entity";
import { getExamPaper } from "@/infrastructure/api/repositories/examPaper.repository";
import { useContest } from "@/features/contest/contexts";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import { modelAvailabilityNotice } from "@/shared/ai/modelAvailabilityNotice";
import { useGradingData } from "./grading/useGradingData";
import { isSubjectiveType } from "./grading/gradingTypes";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import { useBatchGrading } from "./grading/batchGrading/useBatchGrading";
import type { BatchQuestionFiles } from "./grading/batchGrading/batchGradingApi";
import { BATCH_ACTIVE_STATUSES, selectBatchQuestions } from "./grading/batchGrading/batchGradingModel";
import { buildWorkbenchUnits, type GradingWorkbenchUnit } from "./grading/workbench/gradingWorkbenchModel";
import { useAiGradingDrafts } from "./grading/workbench/useAiGradingDrafts";
import { useWorkbenchGrading } from "./grading/workbench/useWorkbenchGrading";
import { useWorkbenchRows } from "./grading/workbench/useWorkbenchRows";
import { useQuestionSuggestions } from "./grading/workbench/useQuestionSuggestions";
import {
    buildStudentRows,
    resolveAnswerSource,
} from "./grading/workbench/workbenchRowModel";
import { computeQuestionStats } from "./grading/workbench/workbenchStatsModel";
import { type AiMode, type AiRange } from "./grading/workbench/WorkbenchAiModal";
import { useTabPanels } from "@/shared/ui/kit";
import { useGradeAppeals } from "@/features/contest/hooks/useGradeAppeals";

type AiScope = "exam" | "question";

export function useGradingWorkspace(registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void) {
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

  return {
    t, questionKindLabel, tChatbot, data, contestId, appeals, updateAppeal, setRetry,
    paper, error, paneTab, setPaneTab, listProps, panelProps, expanded, aiScope,
    setAiScope, filesState, setFilesState, revertOpen, setRevertOpen, modelNotice,
    invalidateProgress, appealRevision, batch, units, labels, unit, aiDrafts, isGroup,
    objective, maxScore, unitAnswers, suggestions, ctx, allRows, stats, rows,
    unitAppeals, displayedRows, sourceFilter, setSourceFilter, unitStates, examSummary,
    examRunning, noticeState, unitRunning, aiBlocked, openRow, drafts, onDraftChange,
    primary, secondary, adoptAll, saving, run, suggestionScores, pendingCount, ungrade,
    ungradeTarget, setUngradeTarget, startAi, progressByUnit,
  };
}
