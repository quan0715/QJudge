import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCopilotRun, type CopilotRunState } from "@copilot";

/**
 * Some commands resolve without telling how they went; only the run state does,
 * and it can be read after the next render. The result waits for that render
 * and resolves to null when the page is gone, so that nobody waits for ever.
 */
export function useSettledRun(): () => Promise<CopilotRunState | null> {
  const { state } = useCopilotRun();
  const [rendered, setRendered] = useState(0);
  const requestedRef = useRef(0);
  const waitersRef = useRef(new Map<number, (state: CopilotRunState | null) => void>());
  const isGoneRef = useRef(false);

  useEffect(() => {
    for (const [request, resolve] of waitersRef.current) {
      if (request > rendered) continue;
      waitersRef.current.delete(request);
      resolve(state);
    }
  }, [rendered, state]);

  useLayoutEffect(() => {
    const waiters = waitersRef.current;
    isGoneRef.current = false;
    return () => {
      isGoneRef.current = true;
      waiters.forEach((resolve) => resolve(null));
      waiters.clear();
    };
  }, []);

  return useCallback(
    () =>
      new Promise((resolve) => {
        if (isGoneRef.current) return resolve(null);
        requestedRef.current += 1;
        waitersRef.current.set(requestedRef.current, resolve);
        setRendered(requestedRef.current);
      }),
    [],
  );
}
