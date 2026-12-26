import { createContext, useContext } from "react";

interface SettingsDialogContextType {
  isOpen: boolean;
  initialTab: number;
  open: (tab?: number) => void;
  close: () => void;
}

export const SettingsDialogContext = createContext<SettingsDialogContextType | undefined>(undefined);

export const useSettingsDialog = () => {
  const ctx = useContext(SettingsDialogContext);
  if (!ctx) throw new Error("useSettingsDialog must be used within SettingsDialogProvider");
  return ctx;
};
