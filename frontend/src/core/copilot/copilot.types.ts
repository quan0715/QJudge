export interface CopilotSessionSummary {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, unknown>;
}

export interface CopilotModel {
  id: string;
  displayName: string;
  description?: string;
  isDefault?: boolean;
  metadata?: Record<string, unknown>;
}

export type CopilotModelStatus =
  | "idle"
  | "loading"
  | "ready"
  | "error"
  | "unavailable";

export interface CopilotSession extends CopilotSessionSummary {
  messages: CopilotMessage[];
}

export type CopilotActiveSessionState =
  | {
      status: "initializing";
      id: null;
      data: null;
      error: null;
    }
  | {
      status: "empty";
      id: null;
      data: null;
      error: null;
    }
  | {
      status: "loading";
      id: string;
      data: CopilotSession | null;
      error: null;
    }
  | {
      status: "ready";
      id: string;
      data: CopilotSession;
      error: null;
    }
  | {
      status: "error";
      id: string | null;
      data: CopilotSession | null;
      error: CopilotError;
    };

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: CopilotMessagePart[];
  createdAt: Date;
  metadata?: Record<string, unknown>;
}

export type CopilotMessagePart =
  | CopilotTextPart
  | CopilotReasoningPart
  | CopilotToolPart
  | CopilotAttachmentPart
  | CopilotDataPart;

export interface CopilotTextPart {
  type: "text";
  text: string;
}

export interface CopilotReasoningPart {
  type: "reasoning";
  text: string;
  state: "streaming" | "complete";
}

export interface CopilotToolPart {
  type: "tool";
  toolCallId: string;
  toolName: string;
  state: "input-streaming" | "input-ready" | "output-ready" | "error";
  input?: unknown;
  output?: unknown;
  error?: CopilotError;
  /** Set when a delegated sub-agent (the tool call with this id) made the call. */
  parentToolCallId?: string;
  /** Live output of a sub-agent; only present on the delegating tool call. */
  activity?: CopilotToolActivity;
}

export interface CopilotToolActivity {
  text: string;
  todos?: readonly unknown[];
}

export interface CopilotAttachmentPart {
  type: "attachment";
  id: string;
  name: string;
  mediaType?: string;
  url?: string;
}

export interface CopilotDataPart {
  type: `data-${string}`;
  data: unknown;
}

export interface CopilotRun {
  id: string;
  sessionId: string;
  status: CopilotRunStatus;
  modelId?: string;
  /** Assistant message targeted by live run events, when allocated by the transport. */
  assistantMessageId?: string;
  /** Backend/source resume cursor. Normalized event ordering is runtime-owned. */
  lastSequence?: number;
  approvalRequest?: CopilotApprovalRequest;
  questionRequest?: CopilotQuestionRequest;
  metadata?: Record<string, unknown>;
}

export type CopilotRunStatus =
  | "queued"
  | "running"
  | "awaiting-approval"
  | "awaiting-answer"
  | "completed"
  | "failed"
  | "cancelled";

export interface CopilotApprovalRequest {
  actions: Array<{
    name: string;
    arguments?: Record<string, unknown>;
  }>;
  allowedDecisions: Array<"approve" | "reject">;
  /** Identifies the pause this request belongs to; sent back with its decisions. */
  pauseSequence?: number;
}

export type CopilotApprovalDecision =
  | { type: "approve" }
  | { type: "edit"; args: Record<string, unknown> }
  | { type: "reject"; message?: string };

/**
 * One answer for every action, or one decision per action in request order.
 * `pauseSequence` comes from the reviewed request, never from the current run:
 * the run may have moved on to actions nobody has seen yet.
 */
export type CopilotApprovalSubmission =
  | "approve"
  | "reject"
  | { decisions: CopilotApprovalDecision[]; pauseSequence: number };

export interface CopilotQuestionRequest {
  /** Identifies the question shown even if another device has already answered it. */
  pauseSequence?: number;
  question: string;
  input: "text" | "choice";
  options?: string[];
}

export type CopilotRunState =
  | { status: "ready"; run: null }
  | { status: "submitted"; run: CopilotRun }
  | { status: "streaming"; run: CopilotRun }
  | {
      status: "awaiting-approval";
      run: CopilotRun;
      request: CopilotApprovalRequest;
      interactionError?: CopilotError;
      interactionPending?: boolean;
    }
  | {
      status: "awaiting-answer";
      run: CopilotRun;
      request: CopilotQuestionRequest;
      interactionError?: CopilotError;
      interactionPending?: boolean;
    }
  | {
      status: "error";
      run: CopilotRun | null;
      error: CopilotError;
    };

export interface CopilotError {
  code: CopilotErrorCode;
  operation:
    | "load-models"
    | "load-sessions"
    | "load-session"
    | "create-session"
    | "update-session"
    | "start-run"
    | "subscribe-run"
    | "cancel-run"
    | "submit-approval"
    | "submit-answer"
    | "upload-attachment";
  message?: string;
  recoverable: boolean;
  /** Minimum reconnect delay requested by the server. */
  retryAfterMs?: number;
  cause?: unknown;
}

export type CopilotErrorCode =
  | "not-found"
  | "forbidden"
  | "transport-error"
  | "validation-error"
  | "stream-disconnected"
  | "stream-sequence-error"
  | "unsupported-capability"
  | "run-failed"
  | "run-timeout"
  | "unknown";

export interface CopilotCreateSessionInput {
  title?: string;
  metadata?: Record<string, unknown>;
}

export type CopilotRenameSessionResult =
  | { ok: true }
  | { ok: false; error: CopilotError };

export type CopilotRemoveSessionResult =
  | { ok: true; activeSessionId: string | null }
  | {
      ok: false;
      activeSessionId: string | null;
      error: CopilotError;
    };

export interface CopilotSendInput {
  text: string;
  attachments?: readonly File[];
  modelId?: string;
  metadata?: Record<string, unknown>;
}

export interface CopilotStartRunInput {
  sessionId: string;
  text: string;
  attachments?: readonly CopilotAttachmentPart[];
  modelId?: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface CopilotSendResult {
  accepted: boolean;
  sessionId: string;
  runId?: string;
  error?: CopilotError;
}

export interface CopilotPendingAttachment {
  id: string;
  file: File;
  status: "pending" | "uploading" | "ready" | "error";
  error?: CopilotError;
}

export interface CopilotRequestOptions {
  signal?: AbortSignal;
  /** Shared only by the initial list, selected conversation and its active run. */
  initialLoad?: object;
}
