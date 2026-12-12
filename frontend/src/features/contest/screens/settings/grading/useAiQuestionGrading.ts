import { useCallback, useMemo, useRef, useState } from "react";
import chatbotRepository from "@/infrastructure/api/repositories/chatbot.repository";
import {
  fetchArtifactContent,
  listArtifacts,
  uploadUserArtifact,
} from "@/infrastructure/api/repositories/artifact.repository";
import {
  bindExistingTaskSession,
  createTaskSession,
} from "@/features/ai-tasks/lib/aiTaskRuntime";
import type { GradingAnswerRow } from "./gradingTypes";
import {
  buildSeedGradeCsv,
  parseCsvContent,
  serializeCsvRows,
} from "./gradeCsv";

export interface AiSuggestion {
  score: number | null;
  reason: string;
  synced: boolean;
}

interface AiState {
  byAnswerId: Record<string, AiSuggestion>;
  error?: string;
  sessionId?: string;
  trackedQuestionId?: string;
}

const MAX_RETRY = 4;
export const AI_GRADING_TASK_TYPE = "grading.question";
const toNumberOrNull = (value: unknown): number | null => {
  if (value == null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const toString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const normalizeAnswerId = (value: unknown): string => String(value ?? "").trim();

function parseSynced(value: unknown): boolean {
  const normalized = String(value ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "y", "synced", "submitted"].includes(normalized);
}

async function seedGradeCsvArtifact(sessionId: string, rows: GradingAnswerRow[]): Promise<void> {
  const csv = buildSeedGradeCsv(rows);
  const file = new File([csv], "grade.csv", { type: "text/csv" });
  await uploadUserArtifact(sessionId, file, { step: "grade" });
}

function parseSuggestions(
  content: string,
  expectedAnswerIds: Set<string>,
): Record<string, AiSuggestion> {
  const results: Record<string, AiSuggestion> = {};
  const rows = parseCsvContent(content);
  if (rows.length < 2) return results;

  const header = rows[0].map((c) => c.trim().toLowerCase());
  const idxAnswerId = header.findIndex(
    (c) => c === "exam_answer_id" || c === "answer_id" || c === "id",
  );
  const idxScore = header.findIndex(
    (c) => c === "score" || c === "suggested_score",
  );
  const idxReason = header.findIndex(
    (c) => c === "reason" || c === "feedback" || c === "comment" || c === "explanation",
  );
  const idxSynced = header.findIndex((c) => c === "synced");
  if (idxAnswerId < 0 || idxScore < 0) return results;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowAnswerId = normalizeAnswerId(row[idxAnswerId]);
    if (!rowAnswerId || !expectedAnswerIds.has(rowAnswerId)) continue;
    const score = toNumberOrNull(row[idxScore]);
    const reason = idxReason >= 0 ? toString(row[idxReason]) : "";
    if (score == null && !reason) continue;
    results[rowAnswerId] = {
      score,
      reason,
      synced: idxSynced >= 0 ? parseSynced(row[idxSynced]) : false,
    };
  }
  return results;
}

function buildPrompt(contestId: string, questionId: string): string {
  return [
    `依 qjudge-exam-grading-sop 批改這題。contest_id: ${contestId}，question_id: ${questionId}。`,
    "學生作答已在 `grade.csv`，rubric 用 `rubric.md`；開始時建立 TODO 讓老師看到進度。",
    "填完 `grade.csv` 就停止，不要寫回或發布成績。",
  ].join("\n");
}

function buildTaskContext(contestId: string, questionId: string): Record<string, string> {
  return { contest_id: contestId, question_id: questionId };
}

function patchSuggestionCsv(
  content: string,
  answerIds: string[],
): string {
  const rows = parseCsvContent(content);
  if (rows.length === 0) return content;
  const answerIdSet = new Set(answerIds.map(normalizeAnswerId));
  const header = rows[0].map((c) => c.trim().toLowerCase());
  const idxAnswerId = header.findIndex(
    (c) => c === "exam_answer_id" || c === "answer_id" || c === "id",
  );
  if (idxAnswerId < 0) return content;

  const idxSynced = header.findIndex((c) => c === "synced");

  const nextRows = rows.map((row) => [...row]);
  let didPatch = false;
  for (let i = 1; i < nextRows.length; i += 1) {
    if (!answerIdSet.has(normalizeAnswerId(nextRows[i][idxAnswerId]))) continue;
    if (idxSynced >= 0) nextRows[i][idxSynced] = "true";
    didPatch = true;
  }
  return didPatch ? serializeCsvRows(nextRows) : content;
}

async function patchGradeCsvArtifact(
  sessionId: string,
  answerIds: string[],
): Promise<void> {
  const artifacts = await listArtifacts({ sessionId, step: "grade" });
  const gradeCsv = artifacts
    .filter((artifact) => artifact.filename.toLowerCase() === "grade.csv")
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];
  if (!gradeCsv) return;
  const content = await fetchArtifactContent(gradeCsv.artifact_id);
  const nextContent = patchSuggestionCsv(content.content, answerIds);
  if (nextContent === content.content) return;
  const file = new File([nextContent], "grade.csv", { type: "text/csv" });
  await uploadUserArtifact(sessionId, file, { step: "grade" });
}

export function useAiQuestionGrading() {
  const [state, setState] = useState<AiState>({
    byAnswerId: {},
  });
  const startInFlightRef = useRef(false);

  const withRetry = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    let attempt = 0;
    let lastError: unknown;
    while (attempt < MAX_RETRY) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        const status = (error as { status?: number })?.status;
        if (status !== 429) {
          throw error;
        }
        const delayMs = Math.min(500 * 2 ** attempt, 4000);
        await new Promise((resolve) => window.setTimeout(resolve, delayMs));
        attempt += 1;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("AI request failed");
  }, []);

  const refreshSuggestions = useCallback(async (
    sessionId: string,
    questionId: string,
    rows: GradingAnswerRow[],
  ): Promise<void> => {
    if (!sessionId || !questionId || rows.length === 0) return;
    const expected = new Set(rows.map((row) => normalizeAnswerId(row.id)));
    const artifacts = await listArtifacts({ sessionId });
    const csvs = artifacts
      .filter((artifact) => {
        const filename = artifact.filename.toLowerCase();
        return filename === "grade.csv" ||
          (filename !== "rubric.md" && artifact.content_type.toLowerCase().includes("csv"));
      })
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

    const merged: Record<string, AiSuggestion> = {};
    for (const artifact of csvs) {
      const content = await fetchArtifactContent(artifact.artifact_id);
      Object.assign(merged, parseSuggestions(content.content, expected));
    }
    if (Object.keys(merged).length > 0) {
      setState((prev) => ({
        ...prev,
        byAnswerId: { ...prev.byAnswerId, ...merged },
      }));
    }
  }, []);

  const start = useCallback(async (
    contestId: string,
    questionId: string,
    rows: GradingAnswerRow[],
    options?: { modelId?: string; title?: string },
  ): Promise<string | null> => {
    if (!contestId || !questionId) return null;
    if (!rows.length) return null;
    if (startInFlightRef.current) return null;
    startInFlightRef.current = true;

    const prompt = buildPrompt(contestId, questionId);
    const modelId = options?.modelId;
    const context = buildTaskContext(contestId, questionId);

    setState({
      byAnswerId: {},
      error: undefined,
      trackedQuestionId: questionId,
    });

    try {
      const { sessionId } = await withRetry(() =>
        createTaskSession({
          taskType: AI_GRADING_TASK_TYPE,
          context,
          prompt,
          title: options?.title,
        }),
      );

      await withRetry(() => seedGradeCsvArtifact(sessionId, rows));

      await withRetry(() =>
        chatbotRepository.startRun(sessionId, prompt, {
          modelOverride: modelId,
        }),
      );
      setState((prev) => ({ ...prev, sessionId, trackedQuestionId: questionId }));
      return sessionId;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : "AI 批改啟動失敗",
      }));
      return null;
    } finally {
      startInFlightRef.current = false;
    }
  }, [withRetry]);

  const markAnswersSynced = useCallback(async (answerIds: string[]): Promise<boolean> => {
    const sessionId = state.sessionId;
    const normalizedAnswerIds = answerIds.map(normalizeAnswerId).filter(Boolean);
    if (!sessionId || normalizedAnswerIds.length === 0) return false;

    try {
      await withRetry(() => patchGradeCsvArtifact(sessionId, normalizedAnswerIds));
      setState((prev) => {
        const nextByAnswerId = { ...prev.byAnswerId };
        for (const answerId of normalizedAnswerIds) {
          const existing = nextByAnswerId[answerId];
          if (existing) {
            nextByAnswerId[answerId] = { ...existing, synced: true };
          }
        }
        return { ...prev, byAnswerId: nextByAnswerId, error: undefined };
      });
      return true;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        error: error instanceof Error ? error.message : "AI 批改送出狀態更新失敗",
      }));
      return false;
    }
  }, [state.sessionId, withRetry]);

  const restore = useCallback(
    async (
      sessionId: string,
      contestId: string,
      questionId: string,
      rows: GradingAnswerRow[],
    ): Promise<string | null> => {
      if (!sessionId || !contestId || !questionId || rows.length === 0) return null;
      try {
        const result = await bindExistingTaskSession({
          sessionId,
          taskType: AI_GRADING_TASK_TYPE,
          context: buildTaskContext(contestId, questionId),
        });
        if (!result.ok) {
          // Context mismatch = 這個 session 是綁在別的題目上，切題目時靜默視為「沒有匹配的 session」。
          if (result.reason === "context_mismatch") {
            setState({ byAnswerId: {} });
            return null;
          }
          setState((prev) => ({ ...prev, error: result.message }));
          return null;
        }
        await refreshSuggestions(sessionId, questionId, rows);
        setState((prev) => ({
          ...prev,
          error: undefined,
          sessionId,
          trackedQuestionId: questionId,
        }));
        return sessionId;
      } catch (error) {
        setState((prev) => ({
          ...prev,
          error: error instanceof Error ? error.message : "AI 批改 session 還原失敗",
        }));
        return null;
      }
    },
    [refreshSuggestions],
  );

  return useMemo(
    () => ({
      resultsByAnswerId: state.byAnswerId,
      error: state.error,
      sessionId: state.sessionId,
      trackedQuestionId: state.trackedQuestionId,
      start,
      markAnswersSynced,
      restore,
      refreshSuggestions,
    }),
    [state, start, markAnswersSynced, restore, refreshSuggestions],
  );
}
