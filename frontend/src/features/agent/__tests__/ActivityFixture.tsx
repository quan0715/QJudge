import { useState, type ReactNode } from "react";
import { AgentActivityContext, type ActivityPanel } from "../contexts/agentActivity";

/** The isolated conversation fixtures have no task server; provide an empty inbox. */
export function ActivityFixture({ children }: { children: ReactNode }) {
  const [panel, display] = useState<ActivityPanel | null>(null);
  return (
    <AgentActivityContext.Provider value={{
      panel, display, currentId: null, tasks: [], tasksError: false,
      preferences: { instructions: "", tokens_today: 0, token_limit: 0 },
      preferencesError: false, loading: false, visit() {}, refresh() {}, async retry() {}, async save() {},
    }}>
      {children}
    </AgentActivityContext.Provider>
  );
}
