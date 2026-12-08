import { createContext, useContext } from "react";

export type AppShellSecondaryValue = { host: HTMLElement | null; register: () => () => void };

export const AppShellSecondaryContext = createContext<AppShellSecondaryValue | null>(null);

/** Whether a second level is showing beside the sidebar, so a workbench can drop its own column. */
export function useAppShellSecondaryDocked() {
  return Boolean(useContext(AppShellSecondaryContext)?.host);
}
