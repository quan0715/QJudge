import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCopilot, useCopilotSessions, type CopilotMessage, type CopilotSuggestion } from "@copilot";
import { ExamApproval } from "./ExamApproval";
import { IconButton } from "@popcornt/ui";
import { useMediaQuery } from "@/shared/hooks";
import { ArrowRight, Button, Notice, Spinner } from "@/shared/ui/kit";
import { useAgentSession } from "../../contexts/agentSession";
import { latestCheck, type OpenFinding, type WorkspaceView } from "../../domain/findings";
import { messagePositions, withoutUnsentMessages } from "../../domain/messageHistory";
import { currentAction, messageProgress } from "../../domain/messageProgress";
import { approvalHistory } from "../../domain/messageSegments";
import { messageText } from "../../domain/messageText";
import { isDisconnected, isRunActive } from "../../domain/runActivity";
import { useAgentRun } from "../../hooks/useAgentRun";
import { useConversationProblem } from "../../hooks/useConversationProblem";
import { useConversationScroll } from "../../hooks/useConversationScroll";
import type { MessageHistory } from "../../hooks/useMessageHistory";
import type { MessageQueueState } from "../../hooks/useMessageQueue";
import { useMissedEnding } from "../../hooks/useMissedEnding";
import type { Panes } from "../../hooks/usePanes";
import type { ReviewNavigation } from "../../hooks/useReviewNavigation";
import type { Workspace } from "../../hooks/useWorkspace";
import { canRetry, delegatedTaskIds, needsLogin, reachedStepLimit, taskReplies } from "../../domain/tasks";
import { useAgentActivity } from "../../contexts/agentActivity";
import { ActivityDialog } from "./ActivityDialog";
import { AgentComposer } from "./AgentComposer";
import { AgentMessage, TeacherText } from "./AgentMessage";
import { TaskResponse } from "./TaskResponse";
import { AgentQuestion } from "./AgentQuestion";
import { useWorkbench } from "../workspace/WorkbenchContext";
import { ConversationHeader } from "./ConversationHeader";
import { FindingList } from "./FindingList";
import { ProgressList } from "./ProgressList";
import { ReviewList } from "./ReviewList";
import { WaitingMessage, WaitingNotice } from "./WaitingMessage";
import styles from "./Conversation.module.scss";

const hasToolCall = ({ parts }: CopilotMessage, toolCallId: string) =>
  parts.some((part) => part.type === "tool" && part.toolCallId === toolCallId);

function suggestionsFor(message: CopilotMessage | undefined): CopilotSuggestion[] {
  if (message?.role !== "assistant") return [];
  const part = [...message.parts].reverse().find((p) => p.type === "data-next-turn-options");
  if (!part || !("data" in part) || !Array.isArray(part.data)) return [];
  return part.data.filter((s): s is CopilotSuggestion =>
    typeof s?.label === "string" && s.label.trim() !== "" && typeof s.message === "string" && s.message.trim() !== "",
  ).slice(0, 3);
}

interface ConversationPaneProps {
  /** Resolves to true once the text was accepted, `onQueued` when it has to wait; then the input is cleared. */
  onSend(text: string, onQueued?: () => void): Promise<boolean>;
  /** Something is on its way; `onSend` refuses anything else until it settles. */
  sending: boolean;
  pendingText?: string | null;
  /** The message that waits until the agent is done. */
  queue: Pick<MessageQueueState, "queued" | "isSending" | "cancel">;
  history: MessageHistory;
  workspace: Workspace;
  /** What the agent showed in this conversation, and what is left to do in the open exam. */
  views: readonly WorkspaceView[];
  findings: readonly OpenFinding[];
  /** What the agent wants to change, and the way to it. */
  navigation: ReviewNavigation;
  panes: Pick<Panes, "isSingle" | "inputRef" | "readingRef" | "movedAtRef"> & Partial<Pick<Panes, "folded" | "fold">>;
  /** The open exam holds text that only the teacher can get saved. */
  isExamCalling: boolean;
}

export function ConversationPane({
  onSend,
  sending,
  pendingText,
  queue,
  history,
  workspace,
  views,
  findings,
  navigation,
  panes: { isSingle, inputRef, readingRef, movedAtRef, folded, fold },
  isExamCalling,
}: ConversationPaneProps) {
  const { t } = useTranslation("agent");
  const activity = useAgentActivity();
  const [reaction, reactTo] = useState<string>();
  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => reactTo(undefined), 1800);
    return () => window.clearTimeout(timer);
  }, [reaction]);
  const { activeSession } = useCopilot();
  const { error: listError } = useCopilotSessions();
  const { reopen } = useAgentSession();
  const run = useAgentRun();
  const { catchUp } = history;
  const { stop } = useMissedEnding(useCallback(() => void catchUp(), [catchUp]));

  const loadError = activeSession.error ?? listError;
  const loading = !loadError && activeSession.data === null && activeSession.status !== "empty";
  const active = isRunActive(run);
  const currentTask = activity?.tasks.find((task) => task.session_id === activity.currentId);
  const working = run.status === "submitted" || run.status === "streaming";
  const switchingDisabled = sending || navigation.review.submitting || queue.isSending;
  const question = run.status === "awaiting-answer" ? run : null;
  const { review } = navigation;
  const approval = run.status === "awaiting-approval" ? run : null;
  /** Nothing would come after a run that could not be stopped. */
  const isStuck = active && run.status === "error" && !isDisconnected(run);
  /** The text is an answer or a comment, or else a message that may have to wait. */
  const isFree = question
    ? !question.interactionPending
    : approval
      ? review.pending !== null && !review.submitting
      : queue.queued === null && !isStuck;
  const problem = useConversationProblem(navigation);

  const sendFailed = run.status === "error" && run.run === null && run.error.operation === "start-run";
  const messages = useMemo(
    () => withoutUnsentMessages(history.messages, sendFailed),
    [history.messages, sendFailed],
  );
  // Positions, unlike ids, stay the same when a stored message replaces a sent one.
  const positions = useMemo(() => messagePositions(messages).map(String), [messages]);
  const last = messages.at(-1);
  const lastRequest = messages.filter(({ role }) => role === "user").at(-1);
  const pendingVisible = !!pendingText && !queue.isSending && queue.queued !== pendingText &&
    !(lastRequest?.metadata?.optimistic && messageText(lastRequest) === pendingText) &&
    !(review.submitting && review.sent.some(({ position, entry }) =>
      String(position) === positions.at(-1) && entry.decisions.some(({ message }) => message === pendingText)));
  const scrollMessages = useMemo(() => {
    const rows = messages.map(({ role }, index) => ({ id: positions[index], role }));
    // The stored user turn will take the same position, so it must not scroll the reader twice.
    if (pendingVisible) rows.push({ id: String(Number(positions.at(-1) ?? 0) + 1), role: "user" });
    return rows;
  }, [messages, positions, pendingVisible]);
  const delegated = useMemo(() => messages.map(delegatedTaskIds), [messages]);
  const latestTaskId = delegated.at(-1)?.at(-1);
  const refresh = activity?.refresh;
  const wasWorking = useRef(false);
  useEffect(() => {
    // Refresh on turn completion even if the final message omits its tool calls.
    if (wasWorking.current && !working) refresh?.();
    wasWorking.current = working;
  }, [working, refresh]);
  useEffect(() => {
    if (latestTaskId) refresh?.();
  }, [refresh, latestTaskId]);
  const replies = useMemo(() => taskReplies(
    messages, delegated, activity?.tasks ?? [], activity?.currentId ? null : activeSession.id,
  ), [messages, delegated, activity?.tasks, activity?.currentId, activeSession.id]);
  const retryable = currentTask && !active && !loading && canRetry(currentTask);
  // Text can arrive while a newly started run still has the submitted status.
  const replying = working && last?.role === "assistant" && last.parts.some(
    (part) => part.type === "text" && part.text.length > 0,
  );
  const { labels } = workspace;
  const { sent } = review;
  // Only for messages with decisions: the others need not render again with every change here.
  const decisions = useMemo(
    () =>
      messages.map((message, index) => {
        const own = sent.filter(({ position }) => String(position) === positions[index]);
        return own.length > 0 || approvalHistory(message).length > 0 ? { sent: own, labels } : undefined;
      }),
    [labels, messages, positions, sent],
  );
  const showProgress = active || (run.status === "error" && run.run !== null);
  const progress = showProgress && last?.role === "assistant" ? messageProgress(last) : [];

  const processing = working && progress.some(({ status }) => status === "in_progress");
  const draft = last?.role === "assistant" ? last.parts.at(-1) : undefined;
  const writing = draft?.type === "data-question-draft" && "data" in draft
    ? draft.data as { number: number; editing: boolean } : null;
  const step = working && last?.role === "assistant" ? currentAction(last) : undefined;
  const aside = !working ? undefined
    : writing ? t(writing.editing ? "revisingQuestion" : "writingQuestion", { number: writing.number })
    : run.run.metadata?.notice ? t("catchingUp")
    : step === "runCode" ? t("checkingAnswer")
    : step === "questions" || step === "exam" || step === "openExam" ? t("readingPaper")
    : replying && !processing ? undefined : t("look");
  const mood = writing && working ? "thinking" : processing || (sending && !working) ? "thinking"
    : replying ? "happy"
    : working ? "thinking"
    : approval ? "review"
    : question ? "listening"
    : "daze";

  const check = workspace.examId === null ? null : latestCheck(views, workspace.examId);
  const lastView = views.at(-1);
  const bench = useWorkbench();
  const isLastOpen = lastView?.workbench === "exam"
    ? bench?.route?.kind === "exam" && bench.route.contestId === lastView.contestId
    : lastView?.contestId === workspace.examId;
  const hasRows =
    navigation.items.length > 0 || (findings.length > 0 && check?.toolCallId === lastView?.toolCallId);
  // The changes that wait lead to their exam themselves. An open exam that fills
  // another screen is led to as well, by its rows if there are any.
  const isOffered = !navigation.canBegin && (!isLastOpen || (isSingle && !hasRows));
  const offered = isOffered ? lastView : undefined;
  const showOffered = ({ contestId, questionId, workbench }: WorkspaceView) => {
    if (workbench === "exam") return isLastOpen ? workspace.reveal() : bench?.configure(contestId);
    if (!isLastOpen) workspace.open(contestId, questionId);
    else if (questionId !== null && workspace.labels.has(questionId)) navigation.select(questionId);
    else workspace.reveal();
  };

  /** On its way, the waiting message is a sent one too, before the server has taken it. */
  const isOut =
    queue.isSending &&
    lastRequest?.metadata?.optimistic === true &&
    messageText(lastRequest) === queue.queued;
  const waitingText = isOut ? null : queue.queued;

  const resend = () => {
    if (lastRequest) void onSend(messageText(lastRequest));
  };

  const takeBack = () => {
    queue.cancel();
    inputRef.current?.focus();
  };

  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const { onScroll, showScrollButton, scrollToBottom } = useConversationScroll({
    containerRef: readingRef,
    messages: scrollMessages,
    activeSessionId: activeSession.id,
    loading,
    interactionRevision: question
      ? `${question.run.id}:${question.request.question}`
      : approval
        ? `${approval.run.id}:${approval.request.pauseSequence}`
        : null,
    extraRows:
      (check ? findings.length : 0) +
      (offered ? 1 : 0) +
      [...replies.values()].reduce((sum, rows) => sum + rows.length + rows.filter((row) => row.text).length, 0) +
      (review.pending ? Math.max(navigation.items.length, 1) : 0),
    queue,
    onReachTop: () => void history.loadOlder(),
  });

  const welcome = !loading && !problem && !active && !messages.length && !pendingVisible && waitingText === null;
  const paper = workspace.paper.status === "ready" ? workspace.paper.contest : null;
  const commentingElsewhere = review.pending?.kind === "workspace" && review.pending.contestId !== workspace.examId;
  const currentLabel = workspace.question && labels.get(workspace.question.id);
  const selected = navigation.shown;
  const adjusting = selected?.proposal.kind === "create" && navigation.items.every(
    ({ proposal }) => proposal.kind === "create" && !review.drafts[proposal.key].verdict,
  ) ? selected.name : undefined;
  return (
    <div className={styles.pane} data-welcome={welcome || undefined}>
      <ConversationHeader
        mood={mood}
        switchingDisabled={switchingDisabled}
        reaction={reaction}
        aside={aside}
        steps={working ? progress : []}
        welcome={welcome}
        hasPaper={!!paper}
        onLeave={workspace.leave}
        isSingle={isSingle}
        exam={
          (workspace.examId !== null || bench?.route)
            ? {
                name: workspace.paper.contest?.name ?? bench?.label ?? t("workspace.name"),
                expanded: !isSingle && !folded,
                show: !isSingle && !folded && fold ? fold : workspace.reveal,
                isCalling: isExamCalling,
              }
            : null
        }
      />
      {activity?.panel && (
        <ActivityDialog
          workspace={workspace}
          switchingDisabled={switchingDisabled || !!question?.interactionPending}
          sessionId={activeSession.id}
        />
      )}
      <div className={styles.body}>
        {(loading || history.loadingOlder) && (
          <Spinner className={styles.loading} label={t(loading ? "loading" : "loadingOlder")} hideLabel />
        )}
        <section
          ref={readingRef}
          className={styles.scroll}
          aria-label={t("conversation")}
          tabIndex={welcome ? -1 : 0}
          onScroll={onScroll}
        >
          {(messages.length > 0 || pendingVisible || waitingText !== null) && (
            <div className={styles.messages}>
              {messages.map((message, index) => (
                <div key={positions[index]} data-message-id={positions[index]} className={styles.message}
                  data-enter={message.metadata?.optimistic === true || undefined}>
                  <AgentMessage
                    message={message}
                    isRunning={active && message === last}
                    {...decisions[index]}
                  />
                  {activity && replies.get(index)?.map(({ task, text }) => (
                    <TaskResponse
                      key={task.session_id}
                      task={task}
                      text={text}
                      disabled={switchingDisabled}
                      onOpen={() => workspace.leave(() => activity.visit(task))}
                      refresh={activity.refresh}
                    />
                  ))}
                  {activity && message === last && message.role === "assistant" && !working &&
                    messageText(message).trim() && (
                    <div className={styles.reactions} role="group" aria-label={t("tasks.react")}>
                      {["👍", "❤️", "😄"].map((emoji, i) => (
                        <Button kind="ghost" key={emoji} aria-label={t("tasks.emoji" + i)}
                          onClick={() => reactTo(emoji)}>{emoji}</Button>
                      ))}
                    </div>
                  )}
                  {message === lastRequest && last?.role === "assistant" && run.status !== "error"
                    && (working ? (run.run.lastSequence ?? 0) > 0 : true) && (
                    <span className={styles.receipt}>{t("readReceipt")}</span>
                  )}
                  {check && hasToolCall(message, check.toolCallId) && (
                    <FindingList
                      findings={findings}
                      labels={workspace.labels}
                      onSelect={navigation.select}
                      leadsAway={isSingle || !!folded}
                    />
                  )}
                  {offered && hasToolCall(message, offered.toolCallId) && (
                    <Button className={styles.show} onClick={() => showOffered(offered)}>
                      {t(offered.workbench === "exam" ? "bench.settings" : "workspace.show")}
                    </Button>
                  )}
                </div>
              ))}
              {run.status === "error" && <ProgressList items={progress.filter((item) => item.status === "fail")} />}
              {question && (
                <AgentQuestion
                  request={question.request}
                  pendingText={pendingText}
                  disabled={sending || (question.interactionPending ?? false)}
                  onAnswer={(answer) => void onSend(answer)}
                />
              )}
              {review.pending?.kind === "workspace" && <ReviewList navigation={navigation} leadsAway={isSingle || !!folded} />}
              {review.pending?.kind === "card" && approval && (
                <ExamApproval
                  request={approval.request}
                  pending={sending || review.submitting}
                  onSubmit={(verdict) => void navigation.decideCard(verdict)}
                />
              )}
              {pendingVisible && (
                <div className={styles.message} data-enter data-message-id={scrollMessages.at(-1)?.id}>
                  <TeacherText text={pendingText} />
                </div>
              )}
              {waitingText !== null && (
                <WaitingMessage
                  text={waitingText}
                  isSending={queue.isSending}
                  inputRef={inputRef}
                  onTakeBack={takeBack}
                />
              )}
            </div>
          )}
        </section>
        {showScrollButton && !welcome && (
          <IconButton className={styles.latest} kind="secondary" label={t("latest")}
            onClick={() => scrollToBottom(reducedMotion ? "auto" : "smooth")}>
            <ArrowRight size={16} aria-hidden="true" />
          </IconButton>
        )}
      </div>
      <div className={styles.footer}>
        <div className={styles.footerContent}>
          {retryable && !loadError ? (
            <Notice tone="warning" title={t(needsLogin(currentTask) ? "tasks.loginAgain"
              : reachedStepLimit(currentTask) ? "problem.stepLimit" : "tasks.status." + currentTask.status)}>
              <Button size="sm" className={styles.noticeAction} onClick={() => activity?.display("tasks")}>
                {t("tasks.tasks")}
              </Button>
            </Notice>
          ) : problem && (
            <Notice tone="danger" title={t(`problem.${problem.kind}`)}>
              {problem.action && (
                <Button
                  size="sm"
                  className={styles.noticeAction}
                  disabled={problem.action === "resend" && sending}
                  onClick={problem.action === "reload" ? () => reopen({ focusInput: true }) : resend}
                >
                  {t(problem.action)}
                </Button>
              )}
            </Notice>
          )}
          <AgentComposer
            welcome={welcome}
            exam={commentingElsewhere ? undefined : paper?.name ?? bench?.label}
            workbench={bench?.route?.kind === "exam" ? (bench.route.contestId ? "settings" : "classroom") : undefined}
            question={selected?.name ?? (currentLabel ? t("workspace.question", { label: currentLabel }) : undefined)}
            answered={!!paper && workspace.paper.answered}
            adjusting={adjusting}
            reviewing={!!approval}
            processing={working}
            sending={sending || review.submitting || !!question?.interactionPending}
            suggestions={!active && !problem ? suggestionsFor(last) : []}
            suggest={!activity?.currentId && (welcome || (!!(paper || bench?.label) && !active && !problem && !check))}
            inputRef={inputRef}
            movedAtRef={movedAtRef}
            canSend={activeSession.status === "ready" && !sending && isFree}
            onSend={onSend}
            running={active}
            canStop={!isDisconnected(run) && !review.submitting}
            onStop={() => {
              queue.cancel();
              void stop();
            }}
          />
          <WaitingNotice queued={queue.queued} inputRef={inputRef} />
        </div>
      </div>
    </div>
  );
}
