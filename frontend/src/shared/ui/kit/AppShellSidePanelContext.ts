import { createContext, useContext, type ReactNode } from "react";

export type AppShellSidePanelResize = {
  /** The card's width in px; with `onResize` the gutter becomes a drag handle. */
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  onResize?: (width: number) => void;
};

export type AppShellSidePanelValue = AppShellSidePanelResize & { label: string; content: ReactNode };

export const AppShellSidePanelContext = createContext<AppShellSidePanelValue | null>(null);

export function useAppShellSidePanel() {
  return useContext(AppShellSidePanelContext);
}
