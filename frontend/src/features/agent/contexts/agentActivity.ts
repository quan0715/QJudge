import { createContext, useContext } from "react";
import type { AgentPreferences, AgentTask, PreferencesChange } from "@/infrastructure/api/repositories/agentSession.repository";

export type ActivityPanel = "tasks" | "preferences";
export interface AgentActivity {
  currentId: string | null;
  tasks: AgentTask[];
  notice?: AgentTask;
  preferences?: AgentPreferences;
  tasksError: boolean;
  preferencesError: boolean;
  loading: boolean;
  panel: ActivityPanel | null;
  display(panel: ActivityPanel | null): void;
  visit(task: AgentTask | null): void;
  refresh(): void;
  save(patch: PreferencesChange): Promise<void>;
  retry(task: AgentTask): Promise<void>;
}

export const AgentActivityContext = createContext<AgentActivity | null>(null);
export const useAgentActivity = () => useContext(AgentActivityContext);
