import { createContext, useContext, type ReactNode } from "react";

export type AppShellSidePanelValue = { label: string; content: ReactNode };

export const AppShellSidePanelContext = createContext<AppShellSidePanelValue | null>(null);

export function useAppShellSidePanel() {
  return useContext(AppShellSidePanelContext);
}
