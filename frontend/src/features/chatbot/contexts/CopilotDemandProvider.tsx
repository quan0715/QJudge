import { useCallback, useMemo, useState, type ReactNode } from "react";
import { type RequestCopilot, CopilotDemandContext } from "./CopilotDemandContext";

/** Tracks screens that need the Copilot runtime even when the chat panel is closed. */
export function CopilotDemandProvider({ children }: { children: ReactNode }) {
  const [requestCount, setRequestCount] = useState(0);
  const requestCopilot = useCallback<RequestCopilot>(() => {
    setRequestCount((count) => count + 1);
    return () => setRequestCount((count) => count - 1);
  }, []);
  const value = useMemo(
    () => ({ isRequested: requestCount > 0, requestCopilot }),
    [requestCopilot, requestCount],
  );
  return (
    <CopilotDemandContext.Provider value={value}>
      {children}
    </CopilotDemandContext.Provider>
  );
}
