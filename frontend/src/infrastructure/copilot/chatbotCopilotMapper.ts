import type {
  ApprovalRequest,
  ChatMessage,
  ChatRun,
  ChatRunStatus,
  ChatSession,
  SubagentActivity,
  ToolInfo,
} from "@/core/types/chatbot.types";
import type {
  CopilotAttachmentPart,
  CopilotApprovalRequest,
  CopilotError,
  CopilotMessage,
  CopilotMessagePart,
  CopilotRun,
  CopilotRunStatus,
  CopilotSession,
  CopilotSessionSummary,
  CopilotToolActivity,
  CopilotToolPart,
} from "@copilot";
import type { ArtifactRecord } from "@/infrastructure/api/repositories/artifact.repository";

export function mapChatRunStatusToCopilot(
  status: ChatRunStatus,
): CopilotRunStatus {
  if (status === "awaiting_approval") return "awaiting-approval";
  if (status === "awaiting_user_answer") return "awaiting-answer";
  return status;
}

export function mapCopilotRunStatusToChat(
  status: CopilotRunStatus,
): ChatRunStatus {
  if (status === "awaiting-approval") return "awaiting_approval";
  if (status === "awaiting-answer") return "awaiting_user_answer";
  return status;
}

export function mapToolInfoToCopilotPart(
  tool: ToolInfo,
  index: number,
): CopilotToolPart {
  const state = tool.isError ? "error" : tool.isRunning ? "input-ready" : "output-ready";
  return {
    type: "tool",
    toolCallId: tool.toolCallId ?? `legacy-tool-${index}-${tool.toolName}`,
    toolName: tool.toolName,
    state,
    input: tool.inputData,
    output: tool.result,
    error: tool.isError
      ? {
          code: "run-failed",
          operation: "subscribe-run",
          message:
            typeof tool.result === "string" ? tool.result : "Tool execution failed",
          recoverable: false,
        }
      : undefined,
    ...(tool.parentToolCallId ? { parentToolCallId: tool.parentToolCallId } : {}),
  };
}

export function mapSubagentActivityToCopilot(
  activity: SubagentActivity,
): CopilotToolActivity {
  return {
    text: activity.text,
    ...(activity.todoItems ? { todos: activity.todoItems } : {}),
  };
}

export function mapChatMessageToCopilot(message: ChatMessage): CopilotMessage {
  const parts: CopilotMessagePart[] = [];
  if (message.content) parts.push({ type: "text", text: message.content });
  if (message.thinkingInfo?.thinking) {
    parts.push({
      type: "reasoning",
      text: message.thinkingInfo.thinking,
      state: message.isThinking ? "streaming" : "complete",
    });
  }
  for (const [index, tool] of (message.toolExecutions ?? []).entries()) {
    const part = mapToolInfoToCopilotPart(tool, index);
    const activity = message.subagentActivity?.[part.toolCallId];
    parts.push(activity ? { ...part, activity: mapSubagentActivityToCopilot(activity) } : part);
  }
  if (message.todoItems) {
    parts.push({ type: "data-todo-items", data: message.todoItems });
  }
  if (message.verificationReports) {
    parts.push({
      type: "data-verification",
      data: message.verificationReports,
    });
  }
  if (message.nextTurnOptions) {
    parts.push({ type: "data-next-turn-options", data: message.nextTurnOptions });
  }
  if (message.approvalHistory) {
    parts.push({ type: "data-approval-history", data: message.approvalHistory });
  }

  return {
    id: message.id,
    role: message.role,
    parts,
    createdAt: new Date(message.timestamp),
  };
}

export function mapChatSessionToCopilot(session: ChatSession): CopilotSession {
  return {
    id: session.id,
    title: session.title,
    createdAt: new Date(session.createdAt),
    updatedAt: new Date(session.updatedAt),
    metadata: session.context ? { ...session.context } : undefined,
    messages: session.messages.map(mapChatMessageToCopilot),
  };
}

export function mapChatSessionToCopilotSummary(
  session: ChatSession,
): CopilotSessionSummary {
  const mapped = mapChatSessionToCopilot(session);
  const { messages: _messages, ...summary } = mapped;
  return summary;
}

export function mapChatApprovalToCopilot(
  request: ApprovalRequest,
  pauseSequence?: number,
): CopilotApprovalRequest | null {
  const actions = request.actionRequests
    .map((action) => ({
      name: action.name.trim(),
      arguments: action.args,
    }))
    .filter((action) => action.name.length > 0);
  if (actions.length === 0) return null;
  const allowedDecisions = request.reviewConfigs
    ?.flatMap((config) => config.allowedDecisions)
    .filter(
      (decision): decision is "approve" | "reject" =>
        decision === "approve" || decision === "reject",
    );
  return {
    actions,
    allowedDecisions:
      request.reviewConfigs === undefined
        ? ["approve", "reject"]
        : [...new Set(allowedDecisions)],
    pauseSequence,
  };
}

export function mapChatRunToCopilot(run: ChatRun): CopilotRun {
  const question = run.questionPayload?.question;
  const mappedApproval = run.approvalPayload?.action_requests
    ? mapChatApprovalToCopilot({
        actionRequests: run.approvalPayload.action_requests,
        reviewConfigs: run.approvalPayload.review_configs?.map((config) => ({
          actionName: config.action_name,
          allowedDecisions: config.allowed_decisions,
        })),
      }, run.pauseSequence)
    : undefined;
  const approvalRequest = mappedApproval ?? undefined;
  return {
    id: run.id,
    sessionId: run.sessionId,
    status: mapChatRunStatusToCopilot(run.status),
    modelId: run.modelId || undefined,
    assistantMessageId:
      run.assistantMessageId === undefined
        ? undefined
        : String(run.assistantMessageId),
    lastSequence: run.lastEventSeq,
    approvalRequest,
    questionRequest:
      typeof question === "string" && question.length > 0
        ? {
            question,
            input: run.questionPayload?.input_type === "choice" ? "choice" : "text",
            options: run.questionPayload?.options,
            pauseSequence: run.pauseSequence,
          }
        : undefined,
  };
}

export function mapCopilotRunToChat(run: CopilotRun): ChatRun {
  return {
    id: run.id,
    sessionId: run.sessionId,
    status: mapCopilotRunStatusToChat(run.status),
    kind: "chat",
    modelId: run.modelId ?? "",
    lastEventSeq: run.lastSequence ?? 0,
    assistantMessageId: run.assistantMessageId,
  };
}

export function mapArtifactRecordToCopilotAttachment(
  artifact: ArtifactRecord,
): CopilotAttachmentPart {
  return {
    type: "attachment",
    id: artifact.artifact_id,
    name: artifact.filename,
    mediaType: artifact.content_type || undefined,
  };
}

export function mapQJudgeError(
  operation: CopilotError["operation"],
  cause: unknown,
  overrides: Partial<Pick<CopilotError, "code" | "recoverable">> = {},
): Error & CopilotError {
  const message = cause instanceof Error ? cause.message : String(cause);
  const status =
    cause && typeof cause === "object" && "status" in cause
      ? (cause as { status?: unknown }).status
      : undefined;
  const classification =
    status === 404
      ? { code: "not-found" as const, recoverable: false }
      : status === 401 || status === 403
        ? { code: "forbidden" as const, recoverable: false }
        : { code: "transport-error" as const, recoverable: true };
  return Object.assign(new Error(message), {
    code: overrides.code ?? classification.code,
    operation,
    recoverable: overrides.recoverable ?? classification.recoverable,
    ...(cause && typeof cause === "object" && "retryAfterMs" in cause
      && typeof cause.retryAfterMs === "number" && Number.isFinite(cause.retryAfterMs)
      ? { retryAfterMs: Math.max(0, cause.retryAfterMs) } : {}),
    cause,
  });
}
