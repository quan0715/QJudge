import { createContext, useContext, type RefObject } from "react";

export type AppShellDrawerContextValue = {
  narrow: boolean;
  open: boolean;
  hasDrawer: boolean;
  drawerId: string;
  hasSecondary: boolean;
  /** Attach the workbench list here to offer a second level in a mobile drawer. */
  setSecondaryHost: (element: HTMLDivElement | null) => void;
  menuRef: RefObject<HTMLButtonElement | null>;
  openDrawer: () => void;
  close: () => void;
};

export const AppShellDrawerContext = createContext<AppShellDrawerContextValue>({
  narrow: false,
  open: false,
  hasDrawer: false,
  drawerId: "",
  hasSecondary: false,
  setSecondaryHost: () => {},
  menuRef: { current: null },
  openDrawer: () => {},
  close: () => {},
});

export function useAppShellDrawer() {
  return useContext(AppShellDrawerContext);
}
