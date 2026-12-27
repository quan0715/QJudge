import type { CopilotTransport } from "@copilot";

export type RunCheck = ReturnType<typeof createRunCheck>;

/**
 * Knows when the runtime is asking the server for the current run. It does so
 * after every run and every load, and shows no run until the answer is there.
 * A message sent meanwhile would lose its reply: a late "none" ends its run too.
 */
export function createRunCheck() {
  let requests = 0;
  const listeners = new Set<() => void>();
  const count = (change: number) => {
    requests += change;
    listeners.forEach((listener) => listener());
  };
  const isChecking = () => requests > 0;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    subscribe,
    getSnapshot: isChecking,
    /** Resolves once no request is open; what came of it is on screen after the next render. */
    finished: () =>
      new Promise<void>((resolve) => {
        if (!isChecking()) return resolve();
        const unsubscribe = subscribe(() => {
          if (isChecking()) return;
          unsubscribe();
          resolve();
        });
      }),
    watch(transport: CopilotTransport): CopilotTransport {
      const { getActiveRun } = transport;
      if (!getActiveRun) return transport;
      return {
        ...transport,
        getActiveRun: async (...input) => {
          count(1);
          try {
            return await getActiveRun.apply(transport, input);
          } finally {
            count(-1);
          }
        },
      };
    },
  };
}
