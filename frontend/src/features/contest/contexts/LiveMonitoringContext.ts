import { createContext, useContext } from "react";
import type { LiveSource, LiveState } from "@/core/entities/liveMonitoring.entity";

interface LiveMonitoringContextValue {
  setSources: (
    sources: Partial<Record<LiveSource, MediaStream | null>>,
  ) => void;
  clearSources: () => void;
  state: LiveState;
}

export const LiveMonitoringContext = createContext<LiveMonitoringContextValue | null>(null);

export const useLiveMonitoring = (): LiveMonitoringContextValue => {
  const context = useContext(LiveMonitoringContext);
  if (!context) {
    throw new Error("useLiveMonitoring must be used within a LiveMonitoringProvider");
  }
  return context;
};
