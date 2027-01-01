import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  agentActivityRepository as api,
  type AgentTask,
  type PreferencesChange,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { isRunning, mainSearch, needsTeacher, taskSearch } from "../domain/tasks";
import { AgentActivityContext, type ActivityPanel } from "./agentActivity";

/** Old answers can be long. Reuse only the exact completed run from this owner's cache. */
async function loadTasks(previous: AgentTask[] = []) {
  const since = previous.reduce<string | undefined>((latest, task) =>
    !latest || Date.parse(task.updated_at) > Date.parse(latest) ? task.updated_at : latest, undefined);
  const tasks = await api.list(since);
  if (!since) return tasks;
  const cached = new Map(previous.map((task) => [task.session_id, task]));
  const merged: AgentTask[] = [];
  for (const task of tasks) {
    if (task.status !== "completed" || task.result_text != null) {
      merged.push(task);
      continue;
    }
    const old = cached.get(task.session_id);
    if (old?.run_id === task.run_id && old.updated_at === task.updated_at && old.status === "completed") {
      merged.push({ ...task, result_text: old.result_text, result_truncated: old.result_truncated });
    } else if (Date.parse(task.updated_at) <= Date.parse(since)) {
      // An older task can re-enter the window, or complete during a concurrent refresh.
      return api.list();
    } else {
      merged.push(task);
    }
  }
  return merged;
}

export function AgentActivityProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <Activity key={user.id} owner={String(user.id)}>{children}</Activity> : null;
}

function Activity({ owner, children }: { owner: string; children: ReactNode }) {
  const [notice, setNotice] = useState<AgentTask>();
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
    queryKey: taskKey,
    queryFn: ({ queryKey }) => loadTasks(queryClient.getQueryData<AgentTask[]>(queryKey)),
    retry: false, gcTime: 0,
    refetchInterval: ({ state }) => state.data?.some(isRunning) ? 1500 : panel === "tasks" ? 3000 : 12000,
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
    if (changed) setNotice(changed);
  }, [inbox.data, currentId]);

  // A toast at the bottom can intercept the next press on Send. The avatar
  // announces one change at a time, and the review count stays in the header.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
  const retry = async (failed: AgentTask) => {
    // One successor per failed attempt, including across devices and lost responses.
    const task = await api.retry(failed.session_id, failed.run_id);
    await queryClient.cancelQueries({ queryKey: taskKey });
    queryClient.setQueryData(taskKey, (old?: AgentTask[]) => old?.map((item) =>
      item.run_id === failed.run_id ? task : item,
    ));
    void inbox.refetch();
  };

  return (
    <AgentActivityContext.Provider value={{
      tasks, preferences: settings.data, currentId,
      notice: notice && notice.session_id !== currentId &&
        tasks.some((task) => task.run_id === notice.run_id && task.status === notice.status) ? notice : undefined,
      tasksError: inbox.isError, preferencesError: settings.isError, loading: inbox.isLoading,
      panel, display, visit, refresh, save, retry,
    }}>
      {children}
    </AgentActivityContext.Provider>
  );
}
