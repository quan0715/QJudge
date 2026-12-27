import { createContext, useContext } from "react";
import type {
  CopilotActiveSessionState,
  CopilotApprovalSubmission,
  CopilotCreateSessionInput,
  CopilotError,
  CopilotModel,
  CopilotModelStatus,
  CopilotPendingAttachment,
  CopilotRemoveSessionResult,
  CopilotRenameSessionResult,
  CopilotSendInput,
  CopilotSendResult,
  CopilotRunState,
  CopilotSessionSummary,
  CopilotSessionLocation,
  CopilotTransport,
  CopilotTransportCapabilities,
  CopilotTranslations,
} from "@/core/copilot";

export type CopilotSessionListStatus =
  | "idle"
  | "loading"
  | "ready"
  | "error";

export interface CopilotStateContextValue {
  transport: CopilotTransport;
  translations: CopilotTranslations;
  capabilities: CopilotTransportCapabilities;
  sessionLocation?: CopilotSessionLocation;
  sessions: readonly CopilotSessionSummary[];
  listStatus: CopilotSessionListStatus;
  sessionError: CopilotError | null;
  activeSession: CopilotActiveSessionState;
  run: CopilotRunState;
}

export interface CopilotSessionCommandsContextValue {
  create(input?: CopilotCreateSessionInput): Promise<string | null>;
  startNew(): void;
  select(id: string): Promise<void>;
  rename(id: string, title: string): Promise<CopilotRenameSessionResult>;
  remove(id: string): Promise<CopilotRemoveSessionResult>;
  refresh(): Promise<void>;
  clearError(): void;
}

export interface CopilotRunCommandsContextValue {
  send(input: CopilotSendInput): Promise<CopilotSendResult>;
  stop(): Promise<void>;
  submitApproval(submission: CopilotApprovalSubmission): Promise<void>;
  submitAnswer(answer: string): Promise<void>;
  retry(): Promise<void>;
  clearError(): void;
}

export interface CopilotComposerContextValue {
  draft: string;
  attachments: readonly CopilotPendingAttachment[];
  canSend: boolean;
  isSending: boolean;
  setDraft(value: string): void;
  addAttachments(files: readonly File[]): Promise<void>;
  removeAttachment(id: string): void;
  send(): Promise<CopilotSendResult>;
  reset(): void;
}

export interface CopilotModelContextValue {
  models: readonly CopilotModel[];
  status: CopilotModelStatus;
  selectedModelId: string | null;
  error: CopilotError | null;
  select(id: string | null): void;
  refresh(): Promise<void>;
}

export const CopilotStateContext = createContext<
  CopilotStateContextValue | undefined
>(undefined);
export const CopilotSessionCommandsContext = createContext<
  CopilotSessionCommandsContextValue | undefined
>(undefined);
export const CopilotRunCommandsContext = createContext<
  CopilotRunCommandsContextValue | undefined
>(undefined);
export const CopilotComposerContext = createContext<
  CopilotComposerContextValue | undefined
>(undefined);
export const CopilotModelContext = createContext<
  CopilotModelContextValue | undefined
>(undefined);

export function useCopilotStateContext(): CopilotStateContextValue {
  const value = useContext(CopilotStateContext);
  if (!value) throw new Error("Copilot hooks must be used inside CopilotProvider");
  return value;
}

export function useCopilotSessionCommandsContext(): CopilotSessionCommandsContextValue {
  const value = useContext(CopilotSessionCommandsContext);
  if (!value) throw new Error("Copilot hooks must be used inside CopilotProvider");
  return value;
}

export function useCopilotRunCommandsContext(): CopilotRunCommandsContextValue {
  const value = useContext(CopilotRunCommandsContext);
  if (!value) throw new Error("Copilot hooks must be used inside CopilotProvider");
  return value;
}

export function useCopilotComposerContext(): CopilotComposerContextValue {
  const value = useContext(CopilotComposerContext);
  if (!value) throw new Error("Copilot hooks must be used inside CopilotProvider");
  return value;
}

export function useCopilotModelContext(): CopilotModelContextValue {
  const value = useContext(CopilotModelContext);
  if (!value) {
    throw new Error("Copilot hooks must be used inside CopilotProvider");
  }
  return value;
}
