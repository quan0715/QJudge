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

export const clearPendingAction = (storageKey: string): void => {
  if (!isBrowser) return;
  window.sessionStorage.removeItem(storageKey);
};
