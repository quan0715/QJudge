import { createContext, useContext } from "react";

export type AppShellSecondaryValue = { host: HTMLElement | null; register: () => () => void };

export const AppShellSecondaryContext = createContext<AppShellSecondaryValue | null>(null);

/** Whether the shell owns the list, beside the sidebar or inside the mobile drawer. */
export function useAppShellSecondaryDocked() {
  return Boolean(useContext(AppShellSecondaryContext)?.host);
}
