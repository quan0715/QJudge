import { createContext, useContext, type RefObject } from "react";

export type AppShellDrawerContextValue = {
  narrow: boolean;
  open: boolean;
  hasDrawer: boolean;
  drawerId: string;
  menuRef: RefObject<HTMLButtonElement | null>;
  openDrawer: () => void;
  close: () => void;
};

export const AppShellDrawerContext = createContext<AppShellDrawerContextValue>({
  narrow: false,
  open: false,
  hasDrawer: false,
  drawerId: "",
  menuRef: { current: null },
  openDrawer: () => {},
  close: () => {},
});

export function useAppShellDrawer() {
  return useContext(AppShellDrawerContext);
}
