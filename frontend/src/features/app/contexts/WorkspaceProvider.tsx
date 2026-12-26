import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { type PanelControl, type WorkspaceContextValue, WorkspaceContext } from "./WorkspaceContext";

const LEFT_STORAGE_KEY = "workspace_left_open";
const RIGHT_STORAGE_KEY = "workspace_right_open";
const MOBILE_BREAKPOINT_PX = 768;

function writeStored(key: string, value: boolean) {
  try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}

function readStored(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v !== null) return v === "true";
    return fallback;
  } catch {
    return fallback;
  }
}

function detectInitialIsMobile(): boolean {
  return typeof window !== "undefined" && window.innerWidth <= MOBILE_BREAKPOINT_PX;
}

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(detectInitialIsMobile);
  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`);
    const apply = () => setMobile(mql.matches);
    apply();
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, []);
  return mobile;
}

function usePanel(storageKey: string, defaultOpen: boolean, isAllowed: boolean): PanelControl {
  const [preference, setPreference] = useState(() => readStored(storageKey, defaultOpen));
  const [disablers, setDisablers] = useState<ReadonlySet<string>>(() => new Set());
  const isDisabled = disablers.size > 0;

  const persist = useCallback((value: boolean) => {
    setPreference(value);
    writeStored(storageKey, value);
  }, [storageKey]);

  const disable = useCallback((id: string) => {
    setDisablers(prev => prev.has(id) ? prev : new Set(prev).add(id));
  }, []);
  const enable = useCallback((id: string) => {
    setDisablers(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  return useMemo(() => ({
    isOpen: preference && !isDisabled && isAllowed,
    isOpenPreference: preference,
    isDisabled,
    isAllowed,
    open: () => { if (isAllowed) persist(true); },
    close: () => persist(false),
    toggle: () => { if (isAllowed) persist(!preference); },
    disable,
    enable,
  }), [preference, isDisabled, isAllowed, persist, disable, enable]);
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const left = usePanel(LEFT_STORAGE_KEY, !isMobile, true);
  const right = usePanel(RIGHT_STORAGE_KEY, false, user?.role === "teacher" || user?.role === "admin");
  const value = useMemo<WorkspaceContextValue>(
    () => ({ isMobile, left, right }),
    [isMobile, left, right],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}
