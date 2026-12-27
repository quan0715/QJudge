import { useCallback, useEffect, useRef } from "react";
import type {
  CopilotCreateSessionInput,
  CopilotRemoveSessionResult,
  CopilotRenameSessionResult,
  CopilotRequestOptions,
  CopilotSession,
  CopilotSessionLocation,
  CopilotStorage,
  CopilotTransport,
} from "@/core/copilot";
import {
  LAST_SESSION_KEY,
  ownershipChangedError,
  preserveActiveRunMetadata,
  summaryFromSession,
  toCopilotError,
  toSessionError,
  type CreateSessionOutcome,
} from "./copilotRuntimeHelpers";
import {
  resolveCopilotSessionBootstrap,
  type CopilotInitialSessionStrategy,
} from "./copilotSessionBootstrap";
import type { useCopilotRunSubscription } from "./useCopilotRunSubscription";
import type { CopilotRuntimeStore } from "./useCopilotRuntimeStore";

interface CopilotSessionCommandsInput {
  enabled: boolean;
  transport: CopilotTransport;
  sessionLocation: CopilotSessionLocation | undefined;
  storage: CopilotStorage | undefined;
  initialSession: CopilotInitialSessionStrategy;
  subscription: ReturnType<typeof useCopilotRunSubscription>;
}

/** Session list, selection and lifecycle commands, plus the initial bootstrap. */
export function useCopilotSessionCommands(
  store: CopilotRuntimeStore,
  {
    enabled,
    transport,
    sessionLocation,
    storage,
    initialSession,
    subscription,
  }: CopilotSessionCommandsInput,
) {
  const {
    setRuntime,
    sessionsRef,
    setListStatus,
    setActiveError,
    setSessionError,
    setDraft,
    setAttachments,
    enabledRef,
    ownershipEpochRef,
    revisionRef,
    activeIdRef,
    newSessionIntentRef,
    summaryRunBySessionRef,
    summaryTerminalRunIdBySessionRef,
    summaryRunRevisionBySessionRef,
    reconnectTimerRef,
    lastSendRef,
    lazyCreateInFlightRef,
  } = store;
  const {
    replaceSessions,
    clearReconnectTimer,
    closeRunSubscription,
    restoreRun,
  } = subscription;
  const sessionListRequestRevisionRef = useRef(0);
  const sessionListRequestAbortRef = useRef<AbortController | null>(null);
  const locationWriteRef = useRef<string | null | undefined>(undefined);

  const invalidateSessionListRequest = useCallback(() => {
    sessionListRequestAbortRef.current?.abort();
    sessionListRequestAbortRef.current = null;
    ++sessionListRequestRevisionRef.current;
  }, []);

  const writeLocation = useCallback(
    (id: string | null) => {
      if (!sessionLocation) return;
      locationWriteRef.current = id;
      sessionLocation.set(id, { replace: true });
      locationWriteRef.current = undefined;
    },
    [sessionLocation],
  );

  const activateSession = useCallback((session: CopilotSession) => {
    const revision = ++revisionRef.current;
    closeRunSubscription();
    activeIdRef.current = session.id;
    setActiveError(null);
    setRuntime((previous) => ({
      ...previous,
      activeSessionId: session.id,
      sessions: { ...previous.sessions, [session.id]: session },
      runs: {
        ...previous.runs,
        [session.id]: { status: "ready", run: null },
      },
    }));
    storage?.set(LAST_SESSION_KEY, session.id);
    return revision;
  }, [activeIdRef, closeRunSubscription, revisionRef, setActiveError, setRuntime, storage]);

  const selectSession = useCallback(
    async (id: string, source: "ui" | "location" | "initial" = "ui", load?: CopilotRequestOptions) => {
      if (!enabledRef.current) return;
      newSessionIntentRef.current = false;
      const ownershipEpoch = ownershipEpochRef.current;
      const revision = ++revisionRef.current;
      const isCurrent = () =>
        enabledRef.current &&
        ownershipEpoch === ownershipEpochRef.current &&
        revision === revisionRef.current;
      activeIdRef.current = id;
      closeRunSubscription();
      setActiveError(null);
      setRuntime((previous) => ({
        ...previous,
        activeSessionId: id,
        sessions: Object.fromEntries(
          Object.entries(previous.sessions).filter(([sessionId]) => sessionId !== id),
        ),
      }));
      if (source !== "location") writeLocation(id);
      try {
        const session = load ? await transport.getSession(id, load) : await transport.getSession(id);
        if (!isCurrent()) return;
        setRuntime((previous) => ({
          ...previous,
          activeSessionId: id,
          sessions: { ...previous.sessions, [id]: session },
        }));
        storage?.set(LAST_SESSION_KEY, id);
        await restoreRun(id, revision, true, load);
      } catch (error) {
        if (!isCurrent()) return;
        const loadError = toCopilotError("load-session", error);
        setActiveError(loadError);
        if (loadError.recoverable) {
          clearReconnectTimer();
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (!isCurrent() || activeIdRef.current !== id) return;
            void selectSession(id, source);
          }, Math.max(1_000, loadError.retryAfterMs ?? 0));
        }
      }
    },
    [
      activeIdRef,
      clearReconnectTimer,
      closeRunSubscription,
      enabledRef,
      newSessionIntentRef,
      ownershipEpochRef,
      reconnectTimerRef,
      restoreRun,
      revisionRef,
      setActiveError,
      setRuntime,
      storage,
      transport,
      writeLocation,
    ],
  );

  const startNew = useCallback(() => {
    if (!enabledRef.current) return;
    newSessionIntentRef.current = true;
    ++revisionRef.current;
    closeRunSubscription();
    activeIdRef.current = null;
    lastSendRef.current = null;
    setActiveError(null);
    setSessionError(null);
    setDraft("");
    setAttachments([]);
    storage?.remove(LAST_SESSION_KEY);
    writeLocation(null);
    setRuntime((previous) => ({
      ...previous,
      activeSessionId: null,
    }));
  }, [
    activeIdRef,
    closeRunSubscription,
    enabledRef,
    lastSendRef,
    newSessionIntentRef,
    revisionRef,
    setActiveError,
    setAttachments,
    setDraft,
    setRuntime,
    setSessionError,
    storage,
    writeLocation,
  ]);

  const isCurrentOwner = useCallback(
    (epoch: number) => enabledRef.current && epoch === ownershipEpochRef.current,
    [enabledRef, ownershipEpochRef],
  );

  const createAndActivate = useCallback(
    async (input?: CopilotCreateSessionInput): Promise<CreateSessionOutcome> => {
      const ownershipEpoch = ownershipEpochRef.current;
      const stale = () => ({ ok: false, error: ownershipChangedError("create-session") } as const);
      if (!isCurrentOwner(ownershipEpoch)) return stale();
      const startedRevision = revisionRef.current;
      const startedListRequestRevision =
        sessionListRequestRevisionRef.current;
      try {
        const session = await transport.createSession(input);
        if (!isCurrentOwner(ownershipEpoch)) return stale();
        if (
          startedListRequestRevision === sessionListRequestRevisionRef.current
        ) {
          invalidateSessionListRequest();
          setListStatus("ready");
        }
        setSessionError(null);
        const summary = summaryFromSession(session);
        replaceSessions([
          summary,
          ...sessionsRef.current.filter((item) => item.id !== session.id),
        ]);
        if (startedRevision !== revisionRef.current) {
          return { ok: true, sessionId: session.id, activated: false };
        }
        newSessionIntentRef.current = false;
        activateSession(session);
        writeLocation(session.id);
        return { ok: true, sessionId: session.id, activated: true };
      } catch (cause) {
        if (!isCurrentOwner(ownershipEpoch)) return stale();
        const error = toSessionError("create-session", cause);
        setSessionError(error);
        return { ok: false, error };
      }
    },
    [
      activateSession,
      invalidateSessionListRequest,
      isCurrentOwner,
      newSessionIntentRef,
      ownershipEpochRef,
      replaceSessions,
      revisionRef,
      sessionsRef,
      setListStatus,
      setSessionError,
      transport,
      writeLocation,
    ],
  );

  const create = useCallback(
    async (input?: CopilotCreateSessionInput): Promise<string | null> => {
      const outcome = await createAndActivate(input);
      return outcome.ok ? outcome.sessionId : null;
    },
    [createAndActivate],
  );

  const ensureSessionForSend = useCallback(async (): Promise<CreateSessionOutcome> => {
    const existingId = activeIdRef.current;
    if (existingId) {
      return { ok: true, sessionId: existingId, activated: true };
    }
    if (lazyCreateInFlightRef.current) {
      return lazyCreateInFlightRef.current;
    }
    const pending = createAndActivate();
    lazyCreateInFlightRef.current = pending;
    const clear = () => {
      if (lazyCreateInFlightRef.current === pending) {
        lazyCreateInFlightRef.current = null;
      }
    };
    void pending.then(clear, clear);
    return pending;
  }, [
    activeIdRef,
    createAndActivate,
    lazyCreateInFlightRef,
  ]);

  // Initial loading tracks selection from mount. A manual refresh may only
  // bootstrap when the user still has no active session or new-chat intent.
  const loadSessions = useCallback((initialRevision?: number) => {
    const ownershipEpoch = ownershipEpochRef.current;
    invalidateSessionListRequest();
    const requestRevision = sessionListRequestRevisionRef.current;
    const runRevisionSnapshot = { ...summaryRunRevisionBySessionRef.current };
    const controller = new AbortController();
    const { signal } = controller;
    sessionListRequestAbortRef.current = controller;
    const initial = initialRevision !== undefined;
    const isCurrent = () =>
      !signal.aborted &&
      requestRevision === sessionListRequestRevisionRef.current &&
      isCurrentOwner(ownershipEpoch);
    let listedLoaded = false;
    setListStatus("loading");

    const pending = (async () => {
      try {
        // A new identity for each bootstrap. Reconnects and manual reads are independent.
        const options = initial ? { signal, initialLoad: {} } : { signal };
        const listed = await transport.listSessions(options);
        if (!isCurrent()) return;
        listedLoaded = true;
        replaceSessions(listed, runRevisionSnapshot);
        if (!initial) {
          setSessionError(null);
          setListStatus("ready");
          if (activeIdRef.current !== null || newSessionIntentRef.current) return;
        }
        const revision = initialRevision ?? revisionRef.current;
        const isSelectionCurrent = () =>
          isCurrent() && revision === revisionRef.current && (initial || activeIdRef.current === null);
        if (!isSelectionCurrent()) return;
        const located = sessionLocation?.get() ?? null;
        const stored = storage?.get(LAST_SESSION_KEY) ?? null;
        let bootstrap;
        try {
          bootstrap = await resolveCopilotSessionBootstrap({
            listed,
            locatedId: located,
            storedId: stored,
            strategy: initialSession,
            load: (id) => transport.getSession(id, options),
          });
        } catch (cause) {
          if (!isSelectionCurrent()) return;
          if (!initial) throw cause;
          ++revisionRef.current;
          activeIdRef.current = located;
          closeRunSubscription();
          setRuntime((previous) => ({ ...previous, activeSessionId: located }));
          setActiveError(toSessionError("load-session", cause));
          setListStatus("ready");
          return;
        }
        if (!isSelectionCurrent()) return;
        replaceSessions(bootstrap.sessions, runRevisionSnapshot);
        if (initial) setListStatus("ready");
        if (bootstrap.clearLocation) writeLocation(null);
        if (initial && bootstrap.selectedSession) {
          const session = bootstrap.selectedSession;
          const activeRevision = activateSession(session);
          await restoreRun(session.id, activeRevision, true, options);
        } else if (bootstrap.selectedId) {
          await selectSession(bootstrap.selectedId, "initial", initial ? options : undefined);
        } else if (bootstrap.create) {
          await create();
        }
      } catch (cause) {
        if (!isCurrent()) return;
        setSessionError(toSessionError("load-sessions", cause));
        setListStatus("error");
      } finally {
        if (initial && listedLoaded && isCurrent()) setListStatus("ready");
        if (sessionListRequestAbortRef.current === controller) {
          sessionListRequestAbortRef.current = null;
        }
      }
    })();

    return {
      pending,
      abort: () => controller.abort(),
      cancelForNavigation() {
        controller.abort();
        if (sessionListRequestAbortRef.current === controller) {
          sessionListRequestAbortRef.current = null;
          ++sessionListRequestRevisionRef.current;
        }
        return listedLoaded;
      },
    };
  }, [
    activateSession,
    activeIdRef,
    closeRunSubscription,
    create,
    initialSession,
    invalidateSessionListRequest,
    isCurrentOwner,
    newSessionIntentRef,
    ownershipEpochRef,
    replaceSessions,
    restoreRun,
    revisionRef,
    selectSession,
    sessionLocation,
    setActiveError,
    setListStatus,
    setRuntime,
    setSessionError,
    storage,
    summaryRunRevisionBySessionRef,
    transport,
    writeLocation,
  ]);

  const refresh = useCallback(async () => {
    if (enabledRef.current) await loadSessions().pending;
  }, [enabledRef, loadSessions]);

  const rename = useCallback(
    async (
      id: string,
      title: string,
    ): Promise<CopilotRenameSessionResult> => {
      const ownershipEpoch = ownershipEpochRef.current;
      const stale = () => ({ ok: false, error: ownershipChangedError("update-session") } as const);
      if (!isCurrentOwner(ownershipEpoch)) return stale();
      try {
        const summary = await transport.renameSession(id, title);
        if (!isCurrentOwner(ownershipEpoch)) return stale();
        invalidateSessionListRequest();
        setSessionError(null);
        setListStatus("ready");
        const previousSummary = sessionsRef.current.find(
          (item) => item.id === id,
        );
        const nextSummary = preserveActiveRunMetadata(summary, previousSummary);
        replaceSessions(
          sessionsRef.current.map((item) =>
            item.id === id ? nextSummary : item,
          ),
        );
        setRuntime((previous) => {
          const session = previous.sessions[id];
          return session
            ? {
                ...previous,
                sessions: {
                  ...previous.sessions,
                  [id]: { ...session, title, updatedAt: summary.updatedAt },
                },
              }
            : previous;
        });
        return { ok: true };
      } catch (cause) {
        if (!isCurrentOwner(ownershipEpoch)) return stale();
        const error = toSessionError("update-session", cause);
        setSessionError(error);
        return { ok: false, error };
      }
    },
    [
      isCurrentOwner,
      invalidateSessionListRequest,
      ownershipEpochRef,
      replaceSessions,
      sessionsRef,
      setListStatus,
      setRuntime,
      setSessionError,
      transport,
    ],
  );

  const remove = useCallback(
    async (id: string): Promise<CopilotRemoveSessionResult> => {
      const ownershipEpoch = ownershipEpochRef.current;
      const stale = () => ({
        ok: false,
        activeSessionId: null,
        error: ownershipChangedError("update-session"),
      } as const);
      if (!isCurrentOwner(ownershipEpoch)) return stale();
      try {
        await transport.deleteSession(id);
        if (!isCurrentOwner(ownershipEpoch)) return stale();
      } catch (cause) {
        if (!isCurrentOwner(ownershipEpoch)) return stale();
        const error = toSessionError("update-session", cause);
        setSessionError(error);
        return {
          ok: false,
          activeSessionId: activeIdRef.current,
          error,
        };
      }
      invalidateSessionListRequest();
      setSessionError(null);
      setListStatus("ready");
      const remaining = sessionsRef.current.filter((item) => item.id !== id);
      delete summaryRunBySessionRef.current[id];
      delete summaryTerminalRunIdBySessionRef.current[id];
      delete summaryRunRevisionBySessionRef.current[id];
      replaceSessions(remaining);
      setRuntime((previous) => {
        const nextSessions = { ...previous.sessions };
        const nextRuns = { ...previous.runs };
        delete nextSessions[id];
        delete nextRuns[id];
        return { ...previous, sessions: nextSessions, runs: nextRuns };
      });
      if (activeIdRef.current !== id) {
        return { ok: true, activeSessionId: activeIdRef.current };
      }
      if (remaining[0]) {
        await selectSession(remaining[0].id);
        return { ok: true, activeSessionId: remaining[0].id };
      }

      ++revisionRef.current;
      closeRunSubscription();
      activeIdRef.current = null;
      storage?.remove(LAST_SESSION_KEY);
      writeLocation(null);
      setRuntime((previous) => ({ ...previous, activeSessionId: null }));

      if (initialSession === "first-or-create") {
        const replacementId = await create();
        return { ok: true, activeSessionId: replacementId };
      }
      return { ok: true, activeSessionId: null };
    },
    [
      isCurrentOwner,
      ownershipEpochRef,
      invalidateSessionListRequest,
      setSessionError,
      setListStatus,
      sessionsRef,
      summaryRunBySessionRef,
      summaryTerminalRunIdBySessionRef,
      summaryRunRevisionBySessionRef,
      replaceSessions,
      setRuntime,
      activeIdRef,
      revisionRef,
      closeRunSubscription,
      storage,
      writeLocation,
      initialSession,
      transport,
      selectSession,
      create,
    ],
  );

  const clearSessionError = useCallback(() => setSessionError(null), [setSessionError]);

  useEffect(() => {
    if (!enabled) return;
    const runRevision = revisionRef;
    const initialLoad = loadSessions(++revisionRef.current);
    const unsubscribe = sessionLocation?.subscribe((id) => {
      if (locationWriteRef.current === id || id === activeIdRef.current) return;
      if (initialLoad.cancelForNavigation()) setListStatus("ready");
      else void refresh();
      if (id) void selectSession(id, "location");
      else {
        ++revisionRef.current;
        closeRunSubscription();
        activeIdRef.current = null;
        setRuntime((previous) => ({ ...previous, activeSessionId: null }));
      }
    });
    return () => {
      initialLoad.abort();
      invalidateSessionListRequest();
      ++runRevision.current;
      unsubscribe?.();
      closeRunSubscription();
    };
  }, [
    activeIdRef,
    closeRunSubscription,
    enabled,
    invalidateSessionListRequest,
    loadSessions,
    refresh,
    revisionRef,
    selectSession,
    sessionLocation,
    setListStatus,
    setRuntime,
  ]);

  return {
    writeLocation,
    invalidateSessionListRequest,
    selectSession,
    startNew,
    create,
    ensureSessionForSend,
    refresh,
    rename,
    remove,
    clearSessionError,
  };
}
