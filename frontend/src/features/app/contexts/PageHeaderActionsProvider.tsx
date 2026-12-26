import { useState, type ReactNode } from "react";
import { PageHeaderActionsReadContext, PageHeaderActionsWriteContext } from "./PageHeaderActionsContext";

export const PageHeaderActionsProvider = ({ children }: { children: ReactNode }) => {
  const [actions, setActions] = useState<ReactNode>(null);
  return (
    <PageHeaderActionsWriteContext.Provider value={setActions}>
      <PageHeaderActionsReadContext.Provider value={actions}>
        {children}
      </PageHeaderActionsReadContext.Provider>
    </PageHeaderActionsWriteContext.Provider>
  );
};
