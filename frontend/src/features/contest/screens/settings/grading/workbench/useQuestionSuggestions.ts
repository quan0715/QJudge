import { useCallback, useEffect, useMemo, useRef } from "react";
import { useCopilotRun, useCopilotSessions } from "@copilot";
import { findLatestTaskSession } from "@/features/ai-tasks/lib/aiTaskRuntime";
import { gradeExamAnswer } from "@/infrastructure/api/repositories/examAnswers.repository";
import { selectEffectiveGradingRun } from "../../copilotGradingSelectors";
import type { GradingAnswerRow } from "../gradingTypes";
import {
  AI_GRADING_TASK_TYPE,
  useAiQuestionGrading,
  type AiSuggestion,
} from "../useAiQuestionGrading";

const ACTIVE_RUN_STATUSES = new Set(["queued", "running", "awaiting-approval", "awaiting-answer"]);
const POLL_MS = 5_000;
const NO_SUGGESTIONS: Readonly<Record<string, AiSuggestion>> = {};

export interface QuestionSuggestions {
  suggestions: Readonly<Record<string, AiSuggestion>>;
  running: boolean;
  error?: string;
  start(rows: readonly GradingAnswerRow[], modelId?: string): Promise<void>;
  adopt(entries: readonly { row: GradingAnswerRow; score: number; feedback: string }[]): Promise<void>;
  skip(answerIds: readonly string[]): Promise<void>;
}

/**
 * Single-question AI suggestions for the workbench. `questionId` is null for a
 * question group: the suggestion flow grades one question at a time.
 */
export function useQuestionSuggestions(
  contestId: string,
  questionId: string | null,
  rows: readonly GradingAnswerRow[],
): QuestionSuggestions {
  const ai = useAiQuestionGrading();
  const { sessions, listStatus, activeSession, refresh: refreshSessions, select } = useCopilotSessions();
  const { state: runState } = useCopilotRun();
  const enabled = Boolean(contestId && questionId && rows.length > 0);
  const bound = Boolean(questionId && ai.sessionId && ai.trackedQuestionId === questionId);
  const sessionId = bound ? (ai.sessionId ?? null) : null;

  const attemptRef = useRef<string | null>(null);
  const { restore } = ai;
  useEffect(() => {
    if (!enabled || !questionId || bound || listStatus === "loading") return;
    const ids = sessions.map((session) => session.id).join("|");
    const key = `${contestId}:${questionId}:${rows.length}::${ids}`;
    if (attemptRef.current === key) return;
    attemptRef.current = key;
    const match = findLatestTaskSession({
      sessions: sessions.map((session) => ({ id: session.id, context: session.metadata })),
      taskType: AI_GRADING_TASK_TYPE,
      context: { contest_id: contestId, question_id: questionId },
    });
    if (match) void restore(match, contestId, questionId, [...rows]);
  }, [bound, contestId, enabled, listStatus, questionId, restore, rows, sessions]);

  const running = useMemo(() => {
    if (!sessionId) return false;
    const run = selectEffectiveGradingRun({
      sessions,
      sessionId,
      activeSessionId: activeSession.id,
      activeRun: runState.status === "ready" ? null : runState.run,
    });
    return Boolean(run && ACTIVE_RUN_STATUSES.has(run.status));
  }, [activeSession.id, runState, sessionId, sessions]);

  const { refreshSuggestions } = ai;
  useEffect(() => {
    if (!sessionId || !questionId || rows.length === 0) return;
    const refresh = () => void refreshSuggestions(sessionId, questionId, [...rows]);
    refresh();
    if (!running) return;
    // The suggestion session is not the chat's active one, so its run status
    // only updates through the session list.
    const timer = window.setInterval(() => {
      refresh();
      void refreshSessions();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [questionId, refreshSessions, refreshSuggestions, rows, running, sessionId]);

  const start = useCallback(
    async (targetRows: readonly GradingAnswerRow[], modelId?: string) => {
      if (!questionId || targetRows.length === 0) return;
      const label = targetRows[0].questionLabel ?? String(targetRows[0].questionIndex);
      const started = await ai.start(contestId, questionId, [...targetRows], { modelId, title: `AI 建議 · ${label}.` });
      if (!started) throw new Error("AI 建議啟動失敗，請稍後再試");
      await refreshSessions();
      // The copilot only attaches to a session's run when the session is selected.
      await select(started);
    },
    [ai, contestId, questionId, refreshSessions, select],
  );

  const markSynced = useCallback(
    async (ids: string[]) => {
      if (ids.length && !(await ai.markAnswersSynced(ids))) {
        throw new Error(ai.error ?? "AI 建議狀態更新失敗");
      }
    },
    [ai],
  );

  const adopt = useCallback<QuestionSuggestions["adopt"]>(
    async (entries) => {
      const results = await Promise.allSettled(
        entries.map(({ row, score, feedback }) => gradeExamAnswer(contestId, row.id, { score, feedback })),
      );
      await markSynced(entries.filter((_, index) => results[index].status === "fulfilled").map(({ row }) => row.id));
      const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    [contestId, markSynced],
  );

  const skip = useCallback((answerIds: readonly string[]) => markSynced([...answerIds]), [markSynced]);

  return {
    suggestions: bound ? ai.resultsByAnswerId : NO_SUGGESTIONS,
    running,
    error: bound ? ai.error : undefined,
    start,
    adopt,
    skip,
  };
}
