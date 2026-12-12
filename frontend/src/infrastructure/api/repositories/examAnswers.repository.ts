import { httpClient, requestJson } from "@/infrastructure/api/http.client";
import { fetchEnvelope, type BaseMeta } from "@/infrastructure/api/envelope";

// ── Types ──

interface ExamAnswerDto {
  id: number;
  question_id: string;
  answer: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface ExamAnswerDetailDto extends ExamAnswerDto {
  is_correct: boolean | null;
  score: string | null;
  feedback: string;
  graded_by_username: string | null;
  graded_at: string | null;
  question_prompt?: string;
  question_type?: string;
  effective_score?: number | null;
  effective_max_score?: number | null;
}

export interface ExamAnswer {
  id: string;
  questionId: string;
  answer: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface ExamAnswerDetail extends ExamAnswer {
  isCorrect: boolean | null;
  score: number | null;
  feedback: string;
  gradedByUsername: string | null;
  gradedAt: string | null;
  questionPrompt?: string;
  questionType?: string;
  /** Score after score policies (redistribute / full marks); null when not counted. */
  effectiveScore?: number | null;
  effectiveMaxScore?: number | null;
}

interface ExamResultsMeta extends BaseMeta {
  total_score?: number;
  max_total_score?: number;
}

/** The student's own published results, scored like the PDF report. */
export interface ExamResults {
  answers: ExamAnswerDetail[];
  totalScore: number;
  maxTotalScore: number;
}

/**
 * Slim DTO for the `?projection=grading` endpoint.
 * Drops per-row question_* / participant name duplicates; consumers join those
 * via {@link getExamQuestions} + contest participants list.
 */
interface ExamAnswerGradingDto {
  id: number;
  question_id: string;
  participant_user_id: number;
  answer: Record<string, unknown>;
  is_correct: boolean | null;
  score: string | null;
  feedback: string;
  graded_by_username: string | null;
  graded_at: string | null;
  is_ai_graded: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExamAnswerGrading {
  id: string;
  questionId: string;
  participantUserId: string;
  answer: Record<string, unknown>;
  isCorrect: boolean | null;
  score: number | null;
  feedback: string;
  gradedByUsername: string | null;
  gradedAt: string | null;
  isAiGraded: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Meta returned by `?projection=grading`. */
interface GradingListMeta extends BaseMeta {
  count?: number;
  projection?: "grading";
  question_id?: string;
}

// ── Mappers ──

const mapAnswerDto = (dto: ExamAnswerDto): ExamAnswer => ({
  id: String(dto.id),
  questionId: String(dto.question_id),
  answer: dto.answer,
  createdAt: dto.created_at,
  updatedAt: dto.updated_at,
});

const mapAnswerGradingDto = (dto: ExamAnswerGradingDto): ExamAnswerGrading => ({
  id: String(dto.id),
  questionId: String(dto.question_id),
  participantUserId: String(dto.participant_user_id),
  answer: dto.answer,
  isCorrect: dto.is_correct,
  score: dto.score != null ? Number(dto.score) : null,
  feedback: dto.feedback ?? "",
  gradedByUsername: dto.graded_by_username,
  gradedAt: dto.graded_at,
  isAiGraded: dto.is_ai_graded === true,
  createdAt: dto.created_at,
  updatedAt: dto.updated_at,
});

const mapAnswerDetailDto = (dto: ExamAnswerDetailDto): ExamAnswerDetail => ({
  ...mapAnswerDto(dto),
  isCorrect: dto.is_correct,
  score: dto.score != null ? Number(dto.score) : null,
  feedback: dto.feedback ?? "",
  gradedByUsername: dto.graded_by_username,
  gradedAt: dto.graded_at,
  questionPrompt: dto.question_prompt,
  questionType: dto.question_type,
  effectiveScore: dto.effective_score != null ? Number(dto.effective_score) : null,
  effectiveMaxScore:
    dto.effective_max_score != null ? Number(dto.effective_max_score) : null,
});

// ── Student API ──

// ── Exam Answer Draft (localStorage backup) ──────────────────────────────────
// Only read drafts scoped to the current student and attempt. Earlier keys have no owner.
const DRAFT_PREFIX = "qjudge.exam.draft.v2";

export const saveExamAnswerDraft = (
  contestId: string,
  questionId: string,
  answer: Record<string, unknown>
): void => {
  try {
    localStorage.setItem(
      `${DRAFT_PREFIX}.${contestId}.${questionId}`,
      JSON.stringify({ answer, ts: Date.now() })
    );
  } catch {
    // localStorage may be unavailable (private browsing quota exceeded, etc.)
  }
};

export const getExamAnswerDraft = (
  scope: string,
  questionId: string,
  serverUpdatedAt?: string,
): Record<string, unknown> | null => {
  try {
    const key = `${DRAFT_PREFIX}.${scope}.${questionId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!Number.isFinite(draft.ts) || !draft.answer || typeof draft.answer !== "object") return null;
    if (draft.ts < Date.now() - 7 * 86400000 || (serverUpdatedAt && draft.ts <= Date.parse(serverUpdatedAt))) {
      localStorage.removeItem(key);
      return null;
    }
    return draft.answer;
  } catch {
    return null;
  }
};

export const clearExamAnswerDraft = (
  contestId: string,
  questionId: string,
  savedAnswer?: Record<string, unknown>
): void => {
  try {
    // A previous write must not discard a newer unsent edit.
    if (savedAnswer !== undefined && JSON.stringify(getExamAnswerDraft(contestId, questionId)) !== JSON.stringify(savedAnswer)) return;
    localStorage.removeItem(`${DRAFT_PREFIX}.${contestId}.${questionId}`);
  } catch {
    // Ignore storage errors (quota/private mode); draft cleanup is best-effort.
  }
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Submit or update a single answer (auto-save) with retry on server errors. */
export const submitExamAnswer = async (
  contestId: string,
  questionId: string,
  answer: Record<string, unknown>
): Promise<ExamAnswer> => {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await httpClient.post(
        `/api/v1/contests/${contestId}/exam-answers/submit/`,
        { question_id: questionId, answer }
      );
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(300 * attempt);
      continue;
    }
    if (response.ok) return mapAnswerDto(await response.json() as ExamAnswerDto);
    if (response.status < 500 || attempt >= 3) {
      const data = await response.json().catch(() => null);
      throw Object.assign(new Error(data?.detail ?? data?.message ?? data?.error ?? "Failed to save answer"), {
        status: response.status,
      });
    }
    await sleep(300 * attempt);
  }
};

/** Get all answers for the current student. */
export const getMyExamAnswers = async (
  contestId: string
): Promise<ExamAnswer[]> => {
  const data = await requestJson<ExamAnswerDto[]>(
    httpClient.get(`/api/v1/contests/${contestId}/exam-answers/my-answers/`),
    "Failed to fetch answers"
  );
  return data.map(mapAnswerDto);
};

/** Get graded results (requires results_published). */
export const getExamResults = async (
  contestId: string
): Promise<ExamResults> => {
  const { data, meta } = await fetchEnvelope<ExamAnswerDetailDto[], ExamResultsMeta>(
    httpClient.get(`/api/v1/contests/${contestId}/exam-answers/results/`),
    "Failed to fetch results"
  );
  return {
    answers: data.map(mapAnswerDetailDto),
    totalScore: Number(meta.total_score ?? 0),
    maxTotalScore: Number(meta.max_total_score ?? 0),
  };
};

// ── TA/Admin API ──

/**
 * Get slim answers optimized for grading screens (TA/admin only).
 *
 * Uses `?projection=grading` so the server strips per-row question/participant
 * name duplicates. Question info should be joined via {@link getExamQuestions}
 * and participant names via the contest participants list.
 *
 * Response is the new envelope shape: `{ data: [...], meta: { count, projection, ... } }`.
 * This returns the `data` array directly plus the envelope's `meta` so callers
 * can surface hints (e.g., count) without re-reading the response.
 */
export const getAllExamAnswersForGrading = async (
  contestId: string,
  opts: { userId?: string; participantId?: string; questionId?: string } = {},
): Promise<{ data: ExamAnswerGrading[]; meta: GradingListMeta }> => {
  const search = new URLSearchParams({ projection: "grading" });
  if (opts.userId) search.set("user_id", opts.userId);
  if (opts.participantId) search.set("participant_id", opts.participantId);
  if (opts.questionId) search.set("question_id", opts.questionId);
  const { data, meta } = await fetchEnvelope<ExamAnswerGradingDto[], GradingListMeta>(
    httpClient.get(
      `/api/v1/contests/${contestId}/exam-answers/all-answers/?${search.toString()}`,
    ),
    "Failed to fetch grading answers",
  );
  return {
    data: data.map(mapAnswerGradingDto),
    meta,
  };
};

/** Grade a single answer (TA only). */
export const gradeExamAnswer = async (
  contestId: string,
  answerId: string,
  payload: { score: number; feedback?: string }
): Promise<ExamAnswerDetail> => {
  const dto = await requestJson<ExamAnswerDetailDto>(
    httpClient.post(
      `/api/v1/contests/${contestId}/exam-answers/${answerId}/grade/`,
      payload
    ),
    "Failed to grade answer"
  );
  return mapAnswerDetailDto(dto);
};

/**
 * Revoke grading for a single answer (TA only).
 *
 * With `expected`, the server clears the grade only if it still matches and
 * otherwise rejects with status 409, leaving the answer unchanged.
 */
export const ungradeExamAnswer = async (
  contestId: string,
  answerId: string,
  expected?: { score: number; feedback: string; batchSessionId?: string }
): Promise<ExamAnswerDetail> => {
  const dto = await requestJson<ExamAnswerDetailDto>(
    httpClient.post(
      `/api/v1/contests/${contestId}/exam-answers/${answerId}/ungrade/`,
      expected
        ? { expected_score: expected.score, expected_feedback: expected.feedback,
            expected_batch_session_id: expected.batchSessionId }
        : undefined
    ),
    "Failed to ungrade answer"
  );
  return mapAnswerDetailDto(dto);
};


export interface BatchGradeWrite {
  exam_answer_id: string;
  question_id: string;
  score: number;
  feedback: string;
  current: boolean;
}

/** Durable batch receipts; restricted to the requesting teacher and contest. */
export const getBatchGradeWrites = async (
  contestId: string,
  sessionId: string,
): Promise<BatchGradeWrite[]> => {
  const response = await requestJson<{ writes: BatchGradeWrite[] }>(
    httpClient.get(`/api/v1/contests/${contestId}/exam-answers/batch-writes/?session_id=${encodeURIComponent(sessionId)}`),
    "無法載入整批批改紀錄",
  );
  return response.writes;
};

export interface GradingUnitProgress {
  unit_id: string;
  question_ids: string[];
  run_id: string;
  total_count: number;
  draft_count: number;
  written_count: number;
  skipped_count: number;
  status: string;
}

export async function getGradingProgress(contestId: string, sessionId: string): Promise<GradingUnitProgress[]> {
  const response = await requestJson<{ units: GradingUnitProgress[] }>(
    httpClient.get(`/api/v1/contests/${contestId}/exam-answers/grading-progress/?session_id=${encodeURIComponent(sessionId)}`),
    "無法載入批改草稿進度",
  );
  return response.units;
}

export interface GradingUnitDetail extends GradingUnitProgress {
  rubric: unknown;
  grades: { exam_answer_id: string; score: number; feedback: string }[];
}

export async function getGradingUnit(contestId: string, sessionId: string, unitId: string): Promise<GradingUnitDetail> {
  const query = new URLSearchParams({ session_id: sessionId, unit_id: unitId });
  return requestJson<GradingUnitDetail>(httpClient.get(`/api/v1/contests/${contestId}/exam-answers/grading-unit/?${query}`), "無法載入批改標準與草稿");
}
