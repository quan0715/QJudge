import { fetchData } from "@/infrastructure/api/envelope";
import { httpClient, requestJson } from "@/infrastructure/api/http.client";
import type {
  EventFeedItem,
  ExamRuntimeState,
} from "@/core/entities/contest.entity";
import type {
  EndExamPayload,
  ExamSessionResponse,
  IExamSessionRepository,
} from "@/core/ports/examSession.repository";
import type { EventFeedItemDto } from "@/infrastructure/api/dto/contest.dto";
import { mapEventFeedItemDto } from "@/infrastructure/mappers/contestParticipant.mapper";

export const getRuntimeState = (contestId: string, signal?: AbortSignal): Promise<ExamRuntimeState> =>
  requestJson<ExamRuntimeState>(httpClient.requestOnce(
    `/api/v1/contests/${encodeURIComponent(contestId)}/exam/runtime-state/`, { method: "GET", signal },
  ), "Failed to refresh exam runtime state");

export const isSubmittedExamSessionResponse = (
  response: ExamSessionResponse | null | undefined
): boolean => response?.exam_status === "submitted";

type EvidenceMode = "anchor_window" | "pre_loss" | "audit";
type EvidenceSourceModule = "screen_share" | "webcam" | "attendance";

interface ExamDashboardQuestionSummaryDto {
  question_id: string;
  question_label?: string;
  order: number;
  title: string;
  kind: string;
  max_score: number;
  answer_count: number;
  missing_count: number;
  average_score: number;
  score_rate: number;
  zero_rate: number;
  full_rate: number;
  status: "stable" | "attention" | "grading";
  objective_stats?: {
    correct_rate: number;
  };
  subjective_stats?: {
    graded_count: number;
    pending_count: number;
    grading_rate: number;
  };
}

export interface ExamDashboardSummaryDto {
  contest: {
    id: string;
    name: string;
    course: string;
    contest_type: "paper_exam" | "coding";
    participant_count: number;
    completed_count: number;
    results_published: boolean;
  };
  summary: {
    average_score: number;
    median_score: number;
    max_total_score: number;
  };
  score_distribution: Array<{
    range_label: string;
    count: number;
  }>;
  questions: ExamDashboardQuestionSummaryDto[];
}

export interface StartExamPrecheckPayload {
  /** What the browser observed while running the environment test. The server
   *  stores it as a client assertion; it is a record, not an attestation. */
  precheck: Record<string, unknown>;
  precheck_client_occurred_at_ms?: number;
}

export const startExam = async (
  contestId: string,
  payload?: StartExamPrecheckPayload,
): Promise<ExamSessionResponse> => {
  const response = await requestJson<ExamSessionResponse>(
    httpClient.post(`/api/v1/contests/${contestId}/exam/start/`, payload ?? {}),
    "Failed to start exam"
  );
  if (response.exam_status === "in_progress" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EXAM_STARTED_EVENT, { detail: { contestId } }));
  }
  return response;
};

export const endExam = async (
  contestId: string,
  payload?: EndExamPayload,
): Promise<ExamSessionResponse> => {
  const response = await requestJson<ExamSessionResponse>(
    httpClient.post(`/api/v1/contests/${contestId}/exam/end/`, payload ?? {}),
    "Failed to end exam"
  );
  if (response.exam_status === "submitted" && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EXAM_SUBMITTED_EVENT, { detail: { contestId } }));
  }
  return response;
};

export const EXAM_STARTED_EVENT = "qjudge:exam-started";
export const EXAM_SUBMITTED_EVENT = "qjudge:exam-submitted";

export const examSessionRepository: IExamSessionRepository = {
  startExam,
  endExam,
};

export const getExamEventFeed = async (
  contestId: string,
  signal?: AbortSignal,
): Promise<EventFeedItem[]> => {
  const data = await requestJson<{
    event_feed?: EventFeedItemDto[];
  }>(
    httpClient.get(`/api/v1/contests/${contestId}/exam/events/`, { signal }),
    "Failed to fetch exam events"
  );
  return Array.isArray(data.event_feed) ? data.event_feed.map(mapEventFeedItemDto) : [];
};

export interface IntegrityEvidenceReviewItem {
  chunkId: string;
  source: "screen_share" | "webcam";
  status: "requested" | "uploaded" | "verified" | "failed" | "unavailable";
  startAtMs: number;
  endAtMs: number;
  byteSize: number;
  codec: string;
  contentType: string;
  url: string | null;
}

export interface IntegrityEvidenceReview {
  evidenceStatus: "pending" | "available" | "unavailable";
  evidenceSources: Record<string, { status: string; chunks: number }>;
  items: IntegrityEvidenceReviewItem[];
}

interface IntegrityEvidenceReviewDto {
  evidence_status: IntegrityEvidenceReview["evidenceStatus"];
  evidence_sources?: IntegrityEvidenceReview["evidenceSources"];
  items?: {
    chunk_id: string | number;
    source: IntegrityEvidenceReviewItem["source"];
    status: IntegrityEvidenceReviewItem["status"];
    start_at_ms: number;
    end_at_ms: number;
    byte_size: number;
    codec: string;
    content_type: string;
    url?: string | null;
  }[];
}

export const getIntegrityEvidenceReview = async (
  contestId: string,
  eventId: string,
): Promise<IntegrityEvidenceReview> => {
  const data = await requestJson<IntegrityEvidenceReviewDto>(
    httpClient.get(`/api/v1/contests/${contestId}/exam/integrity/evidence/review/?event_id=${encodeURIComponent(eventId)}`),
    "Failed to fetch integrity evidence",
  );
  return {
    evidenceStatus: data.evidence_status,
    evidenceSources: data.evidence_sources ?? {},
    items: Array.isArray(data.items) ? data.items.map((item) => ({
      chunkId: String(item.chunk_id), source: item.source, status: item.status,
      startAtMs: item.start_at_ms, endAtMs: item.end_at_ms, byteSize: item.byte_size,
      codec: item.codec, contentType: item.content_type, url: item.url ?? null,
    })) : [],
  };
};

export const getExamDashboardSummary = async (
  contestId: string,
  opts: { kind?: string } = {},
): Promise<ExamDashboardSummaryDto> => {
  const search = new URLSearchParams();
  if (opts.kind) search.set("kind", opts.kind);
  const query = search.toString();
  const url = `/api/v1/contests/${contestId}/exam-answers/dashboard-summary/${query ? `?${query}` : ""}`;
  return fetchData<ExamDashboardSummaryDto>(
    httpClient.get(url),
    "Failed to fetch exam dashboard summary",
  );
};

interface AttendanceEvidenceIntentFrame {
  client_captured_at_ms: number;
  seq: number;
}

interface AttendanceEvidenceIntentRequest {
  event_id: number | string;
  evidence_cluster_id?: string;
  source_module: EvidenceSourceModule;
  evidence_mode: EvidenceMode;
  upload_session_id?: string;
  frames: AttendanceEvidenceIntentFrame[];
  unavailable_reason?: string;
}

interface AttendanceEvidenceIntentItem {
  evidence_frame_id: number;
  seq: number;
  object_key: string;
  source_module: EvidenceSourceModule;
  client_captured_at_ms: number;
  put_url: string;
  required_headers?: Record<string, string>;
}

interface AttendanceEvidenceIntentResponse {
  upload_session_id: string;
  evidence_cluster_id?: string;
  evidence_mode?: EvidenceMode;
  expires_at?: string;
  unavailable?: boolean;
  unavailable_frame_id?: number;
  items: AttendanceEvidenceIntentItem[];
}

interface AttendanceEvidenceConfirmFrame {
  evidence_frame_id: number;
  object_key: string;
  byte_size?: number;
  sha256?: string;
}

export const createAttendanceEvidenceIntent = async (
  contestId: string,
  payload: AttendanceEvidenceIntentRequest
): Promise<AttendanceEvidenceIntentResponse> => {
  return requestJson<AttendanceEvidenceIntentResponse>(
    httpClient.post(`/api/v1/contests/${contestId}/exam/attendance/evidence/intents/`, payload),
    "Failed to create attendance evidence intent"
  );
};

export const confirmAttendanceEvidence = async (
  contestId: string,
  payload: {
    event_id?: number | string;
    upload_session_id?: string;
    frames: AttendanceEvidenceConfirmFrame[];
  }
): Promise<{ confirmed_count: number }> => {
  return requestJson<{ confirmed_count: number }>(
    httpClient.post(`/api/v1/contests/${contestId}/exam/attendance/evidence/confirm/`, payload),
    "Failed to confirm attendance evidence"
  );
};

const feedbackPath = (contestId: string) =>
  `/api/v1/contests/${encodeURIComponent(contestId)}/exam/feedback/`;

export const getExamFeedback = (contestId: string) =>
  requestJson<{ submitted: boolean }>(
    httpClient.get(feedbackPath(contestId)), "Failed to load feedback status",
  );

export const sendExamFeedback = (contestId: string, payload: { rating: number; comment?: string }) =>
  requestJson<{ submitted: boolean }>(
    httpClient.post(feedbackPath(contestId), payload), "Failed to submit feedback",
  );
