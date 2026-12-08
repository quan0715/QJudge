import { createContext, useContext } from "react";

export type AppShellSidebarValue = {
  hasSidebar: boolean;
  collapsed: boolean;
  toggle: () => void;
};

export const AppShellSidebarContext = createContext<AppShellSidebarValue>({
  hasSidebar: false,
  collapsed: false,
  toggle: () => {},
});

/** Lets sidebar content draw itself expanded or as a narrow rail. */
export function useAppShellSidebar() {
  return useContext(AppShellSidebarContext);
}
