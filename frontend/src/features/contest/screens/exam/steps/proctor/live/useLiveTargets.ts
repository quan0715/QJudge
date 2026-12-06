import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import { getLiveMonitoringTargets } from "@/infrastructure/api/repositories/liveMonitoring.repository";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";

const REFRESH_MS = 10_000;
const EMPTY: LiveTargetSnapshot = { observedAt: null, stale: true, targets: [] };

/** Who can be watched right now, asked again every ten seconds while the exam runs. */
export function useLiveTargets({ contestId, enabled, refreshKey }: { contestId: string; enabled: boolean; refreshKey: number }) {
  const { t } = useTranslation("contest");
  // Read through a ref so a new translator does not restart the polling.
  const tRef = useRef(t);
  tRef.current = t;
  const [snapshot, setSnapshot] = useState<LiveTargetSnapshot>(EMPTY);
  const [error, setError] = useState("");
  const [discovering, setDiscovering] = useState(false);

  useEffect(() => {
    setSnapshot(EMPTY);
    setError("");
  }, [contestId, enabled]);

  useEffect(() => {
    if (!contestId || !enabled) return;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      setDiscovering(true);
      try {
        const next = await getLiveMonitoringTargets(contestId, current.signal);
        if (current.signal.aborted) return;
        // A stale reply keeps the windows on screen rather than blanking them.
        setSnapshot((previous) => (next.stale ? { ...previous, stale: true } : next));
        setError("");
      } catch (reason) {
        if (current.signal.aborted) return;
        setSnapshot((previous) => ({ ...previous, stale: true }));
        setError(reason instanceof Error ? reason.message : tRef.current("liveView.discoveryError", "無法取得目前可監看的來源"));
      } finally {
        if (!current.signal.aborted) setDiscovering(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [contestId, enabled, refreshKey]);

  return { snapshot, error, discovering };
}

/**
 * Receive the screens of exactly these students, and no others. When `fullIds` is given, only those
 * students also send their webcam; the rest send just their screen, since thumbnails show no webcam.
 */
export function useLiveSubscription(transport: LiveTransport | null, snapshot: LiveTargetSnapshot, userIds: readonly string[], fullIds?: readonly string[]) {
  const key = userIds.join(",");
  const fullKey = fullIds ? fullIds.join(",") : null;
  const targets = useMemo(() => {
    const wanted = new Set(key ? key.split(",") : []);
    const full = fullKey === null ? null : new Set(fullKey ? fullKey.split(",") : []);
    return snapshot.targets
      .filter((target) => wanted.has(target.userId) && target.sources.includes("screen_share"))
      .map((target) => ({
        identity: target.identity,
        sources: !full || full.has(target.userId) ? target.sources : (["screen_share"] as typeof target.sources),
      }));
  }, [snapshot.targets, key, fullKey]);
  useEffect(() => { transport?.selectTargets(targets); }, [transport, targets]);
}
