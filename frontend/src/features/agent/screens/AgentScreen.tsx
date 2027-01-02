import { useCallback, useMemo, useRef, useState, type CSSProperties, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AgentRail, type AgentNavigation } from "../components/AgentNavigation";
import { useAgentActivity } from "../contexts/agentActivity";
import { SplitView } from "@/shared/ui/kit";
import { ConfirmModal } from "@/shared/ui/modal";
import { ConversationPane } from "../components/conversation/ConversationPane";
import { WorkbenchContext } from "../components/workspace/WorkbenchContext";
import { useWorkspaceLocation } from "../hooks/useWorkspaceLocation";
import { WorkbenchHost } from "../components/workspace/WorkbenchHost";
import { useAgentSession } from "../contexts/agentSession";
import { openFindings, readWorkspaceViews } from "../domain/findings";
import { useAgentSend } from "../hooks/useAgentSend";
import { useConversationCall } from "../hooks/useConversationProblem";
import { useExamRefresh } from "../hooks/useExamRefresh";
import { useMessageHistory } from "../hooks/useMessageHistory";
import { useMessageQueue } from "../hooks/useMessageQueue";
import { usePanes } from "../hooks/usePanes";
import { useProposalReview } from "../hooks/useProposalReview";
import { useQueueTurn } from "../hooks/useQueueTurn";
import { useReviewNavigation } from "../hooks/useReviewNavigation";
import { useShownExam } from "../hooks/useShownExam";
import { useWorkspace, type WorkspaceHandle } from "../hooks/useWorkspace";
import styles from "./AgentScreen.module.scss";

/**
 * Out of reach, but as large as before: every browser keeps the scroll position
 * then, which `display: none` and `hidden` lose.
 */
const HIDDEN: CSSProperties = { visibility: "hidden" };
const hiddenUnless = (isShown: boolean) => (isShown ? undefined : HIDDEN);

interface Props {
  Account?: ComponentType<{ compact: boolean; header: boolean; beforeLeave(go: () => void): void; onClassrooms(): void }>;
}

export default function AgentScreen({ Account }: Props) {
  const navigate = useNavigate();
  const activity = useAgentActivity();
  const { t } = useTranslation("agent");
  const editorRef = useRef<WorkspaceHandle>(null);
  const panes = usePanes();
  const { isSingle, shown, workspaceRef, enter, showConversation } = panes;
  // Keep the paper and conversation layout intact underneath the task list.
  const activityPage = !isSingle && activity?.panel === "tasks";
  const workspace = useWorkspace(editorRef, panes);
  const review = useProposalReview(workspace.paper, workspace);
  const { route, configure, listPapers, explicitWorkbench } = useWorkspaceLocation();
  const navigation = useReviewNavigation(workspace, review, panes.showInput, explicitWorkbench);
  const isCalling = useConversationCall(navigation);
  const [isExamCalling, setExamCalling] = useState(false);
  const { send, sending, pendingText } = useAgentSend({ prepare: workspace.prepareSend, reply: review.reply });
  const history = useMessageHistory();
  const { returned } = useAgentSession();
  const queue = useMessageQueue({
    // Classroom, exam and question identity only. Opening the task list keeps the same target.
    workspace: route ? JSON.stringify(route) : undefined,
    runStatus: useQueueTurn({ history, sending }),
    send,
    restoreDraft: returned.add,
  });
  const { enqueue } = queue;
  const onSend = useCallback(
    (text: string, onQueued?: () => void) =>
      send(text, (waiting) => {
        const isQueued = enqueue(waiting);
        if (isQueued) onQueued?.();
        return isQueued;
      }),
    [enqueue, send],
  );
  const [scope, setScope] = useState<{ id: string; label: string }>();
  const [version, setVersion] = useState(0);
  const scopeId = route?.kind === "exam" ? route.contestId ?? route.classroomId : null;
  const classrooms = () => workspace.leave(() => navigate("/classrooms", { state: { fromAgent: true } }));
  const showPapers = () => workspace.leave(() => {
    const room = route?.kind === "exam" ? route.classroomId : workspace.paper.contest?.boundClassroomId;
    listPapers(room);
    panes.expand();
  });
  const actions: AgentNavigation = {
    classrooms,
    conversation: () => {
      activity?.display(null);
      panes.fold();
    },
    activity: () => activity?.display("tasks"),
    paper: () => {
      activity?.display(null);
      if (route?.kind === "paper" || (route?.kind === "exam" && route.papersOnly)) panes.expand();
      else showPapers();
    },
    account: Account && <Account compact header={isSingle} beforeLeave={workspace.leave} onClassrooms={classrooms} />,
  };
  const bench = {
    navigation: actions,
    showPapers,
    route,
    label: scope && scope.id === scopeId ? scope.label : undefined,
    configure: (id: string | null, classroom?: string | null) => workspace.leave(() => {
      configure(id, classroom);
      panes.showWorkspace();
    }),
    design: workspace.open,
  };
  useShownExam(workspace.show, (id) => workspace.showQuietly(() => {
    if (route?.kind === "exam" && route.contestId === id) setVersion((n) => n + 1);
    else configure(id);
  }));
  useExamRefresh(workspace, review.submitting || review.applying);

  const { examId, paper } = workspace;
  const views = useMemo(() => readWorkspaceViews(history.messages), [history.messages]);
  const findings = useMemo(
    () => (examId !== null && paper.status === "ready" ? openFindings(views, examId, paper.questions) : []),
    [examId, paper.questions, paper.status, views],
  );
  const isOpen = route !== null;
  const fullPaper = panes.expanded && isOpen && shown.workspace && !activityPage;

  return (
    <WorkbenchContext.Provider value={bench}>
      <main className={styles.screen} data-single={isSingle || undefined}>
        {!isSingle && <AgentRail actions={actions} current={activityPage ? "activity" : fullPaper ? "paper" : "conversation"} />}
        {/* Always a split, so that opening an exam does not start the conversation over. */}
        <SplitView
          className={fullPaper ? styles.paperOnly : isOpen && !panes.folded && !activityPage ? styles.split : styles.conversationOnly}
          label={t("workspace.resize")}
          defaultRatio={0.67}
          minRatio={0.46}
          start={
            <div
              className={styles.conversation}
              style={hiddenUnless(shown.conversation || activityPage)}
              inert={!shown.conversation && !activityPage}
              onFocusCapture={() => enter("conversation")}
            >
              <ConversationPane
                activityPage={activityPage}
                onSend={onSend}
                sending={sending}
                pendingText={pendingText}
                queue={queue}
                history={history}
                workspace={workspace}
                views={views}
                findings={findings}
                navigation={navigation}
                panes={panes}
                isExamCalling={isExamCalling}
              />
            </div>
          }
          end={
            isOpen && (
              <section
                ref={workspaceRef}
                className={styles.workspace}
                style={hiddenUnless(shown.workspace)}
                aria-label={t("workspace.name")}
                tabIndex={-1}
                onFocusCapture={() => enter("workspace")}
              >
                <WorkbenchHost
                  route={route}
                  version={version}
                  setScope={setScope}
                  workspace={workspace}
                  findings={findings}
                  navigation={navigation}
                  editorRef={editorRef}
                  way={isSingle || fullPaper ? { go: showConversation, isCalling } : undefined}
                  onNeedsTeacher={setExamCalling}
                />
              </section>
            )
          }
        />
        <ConfirmModal {...workspace.confirmProps} />
      </main>
    </WorkbenchContext.Provider>
  );
}
