import { useCallback, useMemo, useState, type ReactNode } from "react";
import { SettingsDialogContext } from "./SettingsDialogContext";

export const SettingsDialogProvider = ({ children }: { children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [initialTab, setInitialTab] = useState(0);

  const open = useCallback((tab = 0) => {
    setInitialTab(tab);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo(() => ({ isOpen, initialTab, open, close }), [isOpen, initialTab, open, close]);
  return (
    <SettingsDialogContext.Provider value={value}>
      {children}
    </SettingsDialogContext.Provider>
  );
};
