import { useContext, useEffect, useRef } from "react";
import { InlineNotification } from "@carbon/react";
import { useTranslation } from "react-i18next";

import {
  useCopilotComposer,
  useCopilotModels,
  useCopilotRun,
  useCopilotSessions,
  type CopilotError,
  type CopilotEmptyStateProps,
  type CopilotErrorStateProps,
  type CopilotHeaderProps,
  type CopilotHistorySlotProps,
} from "@copilot";
import { MODEL_NOTICE_I18N_KEY, modelAvailabilityNotice } from "@/shared/ai/modelAvailabilityNotice";

import { usePageContextAttachment } from "../../contexts/PageContextAttachmentProvider";
import { ChatHistoryPanel } from "./ChatHistoryPanel";
import { ChatDockHeader } from "./ChatDockHeader";
import { ChatTopBar } from "./ChatTopBar";
import { ComposerBar } from "./ComposerBar";
import { MessageBubble } from "./MessageBubble";
import { MessageList } from "./MessageList";
import { QJudgeChatPresentationContext } from "./qJudgeChatPresentationContext";

export function QJudgeCopilotHeader({
  activeSession,
  onNewSession,
}: CopilotHeaderProps) {
  const sessions = useCopilotSessions();
  const { mode, docked, onClose } = useContext(QJudgeChatPresentationContext);
  const title = activeSession.data?.title;
  const loading = activeSession.status === "initializing" || activeSession.status === "loading";

  if (docked) {
    return (
      <ChatDockHeader
        loading={loading}
        title={title}
        sessions={sessions.sessions}
        currentSessionId={sessions.activeSession.id}
        onSelectSession={(id) => void sessions.select(id)}
        onNewChat={onNewSession}
        onRenameSession={(id, nextTitle) => void sessions.rename(id, nextTitle)}
        onDeleteSession={(id) => void sessions.remove(id)}
        onClose={onClose}
      />
    );
  }

  return (
    <ChatTopBar
      mode="full"
      hideSidebarControl={mode === "sidebar"}
      loading={loading}
      title={title}
      sessions={sessions.sessions}
      currentSessionId={sessions.activeSession.id}
      onSelectSession={(id) => void sessions.select(id)}
      onNewChat={onNewSession}
      onRenameSession={(id, nextTitle) => void sessions.rename(id, nextTitle)}
      onDeleteSession={(id) => void sessions.remove(id)}
      onClose={onClose}
    />
  );
}

export function QJudgeCopilotHistory({
  sessions,
  activeSession,
  onSelect,
  onCreate,
  onRename,
  onRemove,
}: CopilotHistorySlotProps) {
  return (
    <ChatHistoryPanel
      sessions={sessions}
      currentSessionId={activeSession.id}
      onSelectSession={onSelect}
      onNewTask={onCreate}
      onRenameSession={onRename}
      onDeleteSession={onRemove}
    />
  );
}

export function QJudgeCopilotComposer() {
  const { t } = useTranslation("chatbot");
  const { docked, onComposingChange } = useContext(
    QJudgeChatPresentationContext,
  );
  const composer = useCopilotComposer();
  const hasDraft = composer.draft.trim().length > 0;
  useEffect(() => {
    onComposingChange?.(hasDraft);
  }, [hasDraft, onComposingChange]);
  useEffect(() => () => onComposingChange?.(false), [onComposingChange]);
  const run = useCopilotRun();
  const models = useCopilotModels();
  const sessions = useCopilotSessions();
  const pageContext = usePageContextAttachment();
  const isStreaming =
    run.state.status === "submitted" || run.state.status === "streaming";
  const isAwaitingHumanInput =
    run.state.status === "awaiting-approval" ||
    run.state.status === "awaiting-answer";
  const sessionAcceptsInput =
    sessions.activeSession.status === "ready" ||
    sessions.activeSession.status === "empty";
  const runError = run.state.status === "error" ? run.state.error : null;
  const modelNotice = modelAvailabilityNotice({
    status: models.status,
    models: models.models,
    error: models.error,
    runError,
  });
  const refreshedForRef = useRef<CopilotError | null>(null);
  const { refresh: refreshModels } = models;
  useEffect(() => {
    if (modelNotice?.kind !== "model-not-available" || !runError) return;
    if (refreshedForRef.current === runError) return;
    refreshedForRef.current = runError;
    void refreshModels();
  }, [modelNotice?.kind, refreshModels, runError]);
  const disabled =
    !sessionAcceptsInput || isAwaitingHumanInput || composer.isSending || Boolean(modelNotice?.blocking);
  // In the docked panel a failed run is told above the input, where the reader acts next.
  const runFailure = docked && runError && !modelNotice ? runError.message || t("ui.error") : null;
  const notice = modelNotice ? t(MODEL_NOTICE_I18N_KEY[modelNotice.kind]) : runFailure;
  const onNoticeRetry = modelNotice?.blocking
    ? () => void refreshModels()
    : runFailure
      ? () => void run.retry()
      : undefined;

  return (
    <ComposerBar
      value={composer.draft}
      onValueChange={composer.setDraft}
      attachments={composer.attachments}
      onAddAttachments={composer.addAttachments}
      onRemoveAttachment={composer.removeAttachment}
      onSend={async () => (await composer.send()).accepted}
      canSend={composer.canSend}
      models={models.models}
      selectedModelId={models.selectedModelId}
      onModelChange={(id) => models.select(id)}
      onStop={() => void run.stop()}
      isStreaming={isStreaming}
      disabled={disabled}
      sessionNotice={run.notice}
      notice={notice}
      onNoticeRetry={onNoticeRetry}
      messages={sessions.activeSession.data?.messages ?? []}
      pageContextLabel={pageContext.label}
      onDismissPageContext={pageContext.dismiss}
      flush={docked}
    />
  );
}

export function QJudgeCopilotEmptyState(_props: CopilotEmptyStateProps) {
  const sessions = useCopilotSessions();
  const run = useCopilotRun();
  return (
    <MessageList
      messages={[]}
      activeSessionId={sessions.activeSession.id}
      activeSession={sessions.activeSession}
      run={run.state}
      messageComponent={MessageBubble}
    />
  );
}

export function QJudgeCopilotErrorState({
  error,
  onRetry,
}: CopilotErrorStateProps) {
  const { t } = useTranslation("chatbot");
  const { docked } = useContext(QJudgeChatPresentationContext);
  const run = useCopilotRun();
  // The docked composer already tells this run's failure.
  if (docked && run.state.status === "error" && run.state.error === error) return null;
  return (
    <div>
      <InlineNotification
        hideCloseButton
        kind="error"
        lowContrast
        role="alert"
        title={error.message ?? t("ui.error")}
      />
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {t("ui.retry")}
        </button>
      )}
    </div>
  );
}
