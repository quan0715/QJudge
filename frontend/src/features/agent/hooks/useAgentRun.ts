import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useCopilotRun, type CopilotRunState } from "@copilot";
import { useAgentSession } from "../contexts/agentSession";
import { currentRunState } from "../domain/pauses";

/** The run for everything on this page: without decisions that have already been made. */
export function useAgentRun(): CopilotRunState {
  const { state } = useCopilotRun();
  const { pauses } = useAgentSession();
  const known = useSyncExternalStore(pauses.subscribe, pauses.getSnapshot);

  useEffect(() => {
    if (state.status === "awaiting-approval") pauses.see(state.run.id, state.request);
  }, [pauses, state]);

  return useMemo(() => currentRunState(state, known), [known, state]);
}
