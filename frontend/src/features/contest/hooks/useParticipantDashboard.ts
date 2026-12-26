import { useContestPolling } from "./useContestPolling";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ParticipantDashboard } from "@/core/entities/contest.entity";
import { getParticipantDashboard } from "@/infrastructure/api/repositories";

export const useParticipantDashboard = (
  contestId: string | undefined,
  userId: string | null | undefined,
  options: { refreshIntervalMs?: number } = {},
) => {
  const { refreshIntervalMs } = options;
  const key = useMemo(() => contestId && userId ? { contestId, userId } : null, [contestId, userId]);
  const [snapshot, setSnapshot] = useState<{
    key: typeof key;
    data: ParticipantDashboard | null;
    error: string;
    loading: boolean;
  }>({ key: null, data: null, error: "", loading: false });

  // Each selection owns a separate request lifetime, including A → B → A.
  const active = useRef<{
    key: NonNullable<typeof key>;
    controller: AbortController;
    pending: boolean;
    trailing: boolean;
  } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    const selection = active.current;
    if (!selection || selection.key !== key || !key) return;
    if (selection.pending) {
      selection.trailing = true;
      return;
    }
    const { signal } = selection.controller;
    selection.pending = true;
    do {
      selection.trailing = false;
      try {
        const data = await getParticipantDashboard(key.contestId, key.userId, signal);
        if (signal.aborted) return;
        setSnapshot({ key, data, loading: false, error: "" });
      } catch (err) {
        if (signal.aborted) return;
        const error = err instanceof Error ? err.message : "Failed to fetch participant dashboard";
        setSnapshot(prev => ({ key, data: prev.key === key ? prev.data : null, loading: false, error }));
      }
    } while (selection.trailing);
    selection.pending = false;
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    active.current = { key, controller, pending: false, trailing: false };
    void load();
    return () => {
      active.current = null;
      controller.abort();
    };
  }, [key, load]);

  const refresh = useCallback(async () => {
    if (!key || active.current?.key !== key) return;
    setSnapshot(prev => ({ key, data: prev.key === key ? prev.data : null, loading: true, error: "" }));
    await load();
  }, [key, load]);

  useContestPolling(refresh, { intervalMs: key ? refreshIntervalMs : undefined });
  const { data, loading, error } = snapshot.key === key
    ? snapshot
    : { data: null, loading: Boolean(key), error: "" };
  return { data, loading, error, refresh };
};

export default useParticipantDashboard;
