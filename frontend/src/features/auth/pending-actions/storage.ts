import type { PendingActionConfig } from "./types";

const isBrowser = typeof window !== "undefined";

export const storePendingAction = (storageKey: string, value: string): void => {
  if (!isBrowser) return;
  const normalized = value.trim();
  if (!normalized) return;
  window.sessionStorage.setItem(storageKey, normalized);
};

export const getPendingAction = (storageKey: string): string | null => {
  if (!isBrowser) return null;
  return window.sessionStorage.getItem(storageKey);
};

/** The stored value of an action, ignoring one the action does not accept. */
export const getPendingValue = (
  action: Pick<PendingActionConfig, "storageKey" | "accepts">,
): string | null => {
  const value = getPendingAction(action.storageKey);
  return value && (action.accepts?.(value) ?? true) ? value : null;
};

export const clearPendingAction = (storageKey: string): void => {
  if (!isBrowser) return;
  window.sessionStorage.removeItem(storageKey);
};
