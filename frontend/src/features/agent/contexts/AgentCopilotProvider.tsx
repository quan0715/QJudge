import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import agentSessionRepository, {
  type AgentSessionRepository,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { agentCopilotTransport, taskCopilotDependencies } from "@/infrastructure/copilot/agentCopilotDependencies";
import { agentCopilotStorage } from "@/infrastructure/copilot/agentCopilotTransport";
import { mapChatMessageToCopilot } from "@/infrastructure/copilot/chatbotCopilotMapper";
import { CopilotProvider, type CopilotStorage, type CopilotTransport } from "@copilot";
import { useAgentActivity } from "./agentActivity";
import type { SentDecision } from "../domain/decisionResults";
import { createMessageQueue, createReturnedText } from "../domain/messageQueue";
import { createPauseLedger } from "../domain/pauses";
import { createRunCheck } from "../domain/runCheck";
import {
  AgentDraftContext,
  AgentInputFocusContext,
  AgentPaneContext,
  AgentSessionContext,
  QuestionCarryoverContext,
  type AgentSessionValue,
  type InputFocus,
  type PaneName,
  type QuestionCarryover,
} from "./agentSession";

function conversationMemory() {
  let draft = "";
  return {
    readDraft: () => draft,
    saveDraft: (text: string) => { draft = text; },
    queue: createMessageQueue(),
    returned: createReturnedText(),
    review: { current: null } as NonNullable<AgentSessionValue["reviewMemory"]>,
    changes: { current: { settled: Promise.resolve(), changes: new Map(), place: null } } as { current: QuestionCarryover },
  };
}

interface AgentCopilotBoundaryProps {
  memory?: ReturnType<typeof conversationMemory>;
  repository: AgentSessionRepository;
  transport: CopilotTransport;
  storage?: CopilotStorage;
  ownerKey: string | null;
  children: ReactNode;
}

export function AgentCopilotBoundary({
  memory,
  repository,
  transport,
  storage,
  ownerKey,
  children,
}: AgentCopilotBoundaryProps) {
  // A new key is the only way to make CopilotProvider pick its session again.
  const [generation, setGeneration] = useState(0);
  const [saved] = useState(() => memory ?? conversationMemory());
  const [draft, setDraft] = useState(saved.readDraft);
  useLayoutEffect(() => { saved.saveDraft(draft); }, [saved, draft]);
  const [pane, setPane] = useState<PaneName | null>(null);
  const inputFocusRef = useRef<InputFocus>(null);
  const carryoverRef = saved.changes;
  const [pauses] = useState(createPauseLedger);
  const { queue, returned, review: reviewMemoryRef } = saved;
  const [runCheck] = useState(createRunCheck);
  const unconfirmedRef = useRef<SentDecision | null>(null);
  const holdsRef = useRef(0);
  const waitingReopenRef = useRef<{ focusInput: boolean } | null>(null);
  const session = useMemo<AgentSessionValue>(() => {
    const reopen: AgentSessionValue["reopen"] = ({ focusInput = false } = {}) => {
      if (holdsRef.current > 0) {
        waitingReopenRef.current = { focusInput: focusInput || (waitingReopenRef.current?.focusInput ?? false) };
        return;
      }
      if (focusInput) {
        inputFocusRef.current = "end";
        setPane("conversation");
      }
      setGeneration((current) => current + 1);
    };
    const hold = () => {
      let isHeld = true;
      holdsRef.current += 1;
      return () => {
        if (!isHeld) return;
        isHeld = false;
        holdsRef.current -= 1;
        const waiting = waitingReopenRef.current;
        if (holdsRef.current > 0 || waiting === null) return;
        waitingReopenRef.current = null;
        reopen(waiting);
      };
    };
    return {
      pauses,
      reviewMemory: reviewMemoryRef,
      unconfirmedRef,
      hold,
      queue,
      returned,
      runCheck,
      getLatest: async () => {
        const { session, activeRun } = await repository.open();
        const { id, messages } = session;
        return {
          sessionId: id,
          messages: messages.map(mapChatMessageToCopilot),
          isRunActive: activeRun !== null,
          lastRunStatus: messages.filter(({ role }) => role === "assistant").at(-1)?.runStatus,
        };
      },
      reopen,
      restart: async (expectedSessionId) => {
        // Before the request: it must not go out into a conversation that is being closed.
        const waiting = queue.cancel();
        if (waiting !== null) returned.add(waiting);
        await repository.restart(expectedSessionId);
        reviewMemoryRef.current = null;
        unconfirmedRef.current = null;
        reopen({ focusInput: true });
      },
      getMessagesBefore: async (ordinal) =>
        (await repository.getMessagesBefore(ordinal)).map(mapChatMessageToCopilot),
    };
  }, [pauses, queue, repository, returned, reviewMemoryRef, runCheck]);
  const watchedTransport = useMemo(() => runCheck.watch(transport), [runCheck, transport]);
  const draftValue = useMemo(() => [draft, setDraft] as const, [draft]);
  const paneValue = useMemo(() => [pane, setPane] as const, [pane]);

  return (
    <AgentSessionContext.Provider value={session}>
      <AgentDraftContext.Provider value={draftValue}>
        <AgentInputFocusContext.Provider value={inputFocusRef}>
          <AgentPaneContext.Provider value={paneValue}>
            <QuestionCarryoverContext.Provider value={carryoverRef}>
              <CopilotProvider
                key={generation}
                transport={watchedTransport}
                storage={storage}
                ownerKey={ownerKey}
                initialSession="first"
              >
                {children}
              </CopilotProvider>
            </QuestionCarryoverContext.Provider>
          </AgentPaneContext.Provider>
        </AgentInputFocusContext.Provider>
      </AgentDraftContext.Provider>
    </AgentSessionContext.Provider>
  );
}

/** Shared only while the signed-in teacher navigates within this tab. */
export interface AgentMemory {
  ownerKey: string | null;
  byTask: Map<string | null, ReturnType<typeof conversationMemory>>;
}

export function AgentCopilotProvider({ children, memory }: { children: ReactNode; memory?: AgentMemory }) {
  const { user } = useAuth();
  const ownerKey = user ? String(user.id) : null;
  const taskId = useAgentActivity()?.currentId ?? null;
  const saved = memory?.ownerKey === ownerKey ? memory.byTask : undefined;
  return <Conversations key={ownerKey} ownerKey={ownerKey} taskId={taskId} saved={saved}>{children}</Conversations>;
}

/** In-memory only, cleared at account change. No question content in browser storage. */
function Conversations({ ownerKey, taskId, children, saved }: {
  saved?: AgentMemory["byTask"];
  ownerKey: string | null; taskId: string | null; children: ReactNode;
}) {
  const [conversations] = useState(() => saved ?? new Map<string | null, ReturnType<typeof conversationMemory>>());
  // A queued instruction belongs to the previous exam. Restore it for review
  // on leaving the agent, never auto-send it against a different classroom.
  useEffect(() => () => {
    for (const { queue, returned } of conversations.values()) {
      const waiting = queue.cancel();
      if (waiting !== null) returned.add(waiting);
    }
  }, [conversations]);
  const memory = useMemo(() => conversations.get(taskId) ?? conversationMemory(), [conversations, taskId]);
  useLayoutEffect(() => { conversations.set(taskId, memory); }, [conversations, memory, taskId]);
  const dependencies = useMemo(() => taskId
    ? taskCopilotDependencies(taskId)
    : { repository: agentSessionRepository, transport: agentCopilotTransport }, [taskId]);
  return (
    <AgentCopilotBoundary
      key={taskId ? "task:" + taskId : "main"}
      memory={memory}
      {...dependencies}
      storage={agentCopilotStorage}
      ownerKey={taskId ? ownerKey + ":task:" + taskId : ownerKey}
    >
      {children}
    </AgentCopilotBoundary>
  );
}
