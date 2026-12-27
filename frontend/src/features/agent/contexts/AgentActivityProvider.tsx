import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  agentActivityRepository as api,
  type AgentTask,
  type PreferencesChange,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { useToast } from "@/shared/contexts";
import { isRunning, mainSearch, needsLogin, needsTeacher, taskSearch } from "../domain/tasks";
import { AgentActivityContext, type ActivityPanel } from "./agentActivity";

export function AgentActivityProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <Activity key={user.id} owner={String(user.id)}>{children}</Activity> : null;
}

function Activity({ owner, children }: { owner: string; children: ReactNode }) {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const currentId = params.get("task") || null;
  const previousMain = useRef<string | null>(null);
  const [panel, display] = useState<ActivityPanel | null>(null);
  const queryClient = useQueryClient();
  const taskKey = ["xiaomi", owner, "tasks"];
  const prefKey = ["xiaomi", owner, "preferences"];
  const inbox = useQuery({
    queryKey: taskKey, queryFn: api.list, retry: false, gcTime: 0,
    refetchInterval: ({ state }) => panel === "tasks" || state.data?.some(isRunning) ? 3000 : 12000,
  });
  const settings = useQuery({
    queryKey: prefKey, queryFn: api.preferences, retry: false, gcTime: 0, refetchInterval: 60000,
  });
  const tasks = inbox.data ?? [];

  const previous = useRef<Map<string, AgentTask["status"]> | null>(null);
  useEffect(() => {
    if (!inbox.data) return;
    const before = previous.current;
    previous.current = new Map(inbox.data.map((task) => [task.session_id, task.status]));
    if (!before) return;
    const changed = inbox.data.find((task) => task.session_id !== currentId &&
      before.get(task.session_id) !== task.status &&
      (needsTeacher(task) || task.status === "completed" || task.status === "failed"));
    if (changed) showToast({
      kind: changed.status === "failed" ? "warning" : "info",
      title: t(needsLogin(changed) ? "tasks.loginAgain" : "tasks.status." + changed.status),
      subtitle: changed.title,
      action: { label: t("tasks.check"), onClick: () => display("tasks") },
    });
  }, [inbox.data, currentId, showToast, t]);

  const visit = (task: AgentTask | null) => {
    display(null);
    if (task && !currentId) previousMain.current = search;
    navigate({ pathname: "/agent", search: task ? taskSearch(task) : previousMain.current ?? mainSearch(search) });
  };
  const { refetch: fetchTasks } = inbox;
  const { refetch: fetchPreferences } = settings;
  const refresh = useCallback(() => {
    void fetchTasks();
    void fetchPreferences();
  }, [fetchTasks, fetchPreferences]);
  const save = async (patch: PreferencesChange) => {
    const saved = await api.save(patch);
    await queryClient.cancelQueries({ queryKey: prefKey });
    queryClient.setQueryData(prefKey, saved);
  };
  const retried = (task: AgentTask) => {
    queryClient.setQueryData(taskKey, (old?: AgentTask[]) => [
      task, ...(old ?? []).filter((item) => item.session_id !== task.session_id),
    ]);
    void inbox.refetch();
  };

  return (
    <AgentActivityContext.Provider value={{
      tasks, preferences: settings.data, currentId,
      tasksError: inbox.isError, preferencesError: settings.isError, loading: inbox.isLoading,
      panel, display, visit, refresh, save, retried,
    }}>
      {children}
    </AgentActivityContext.Provider>
  );
}
