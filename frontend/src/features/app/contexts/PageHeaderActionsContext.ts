import { createContext, useContext, type ReactNode } from "react";

type HeaderActions = ReactNode;
type SetHeaderActions = (actions: HeaderActions) => void;

export const PageHeaderActionsReadContext = createContext<HeaderActions>(null);
export const PageHeaderActionsWriteContext = createContext<SetHeaderActions>(() => {});

/** Used by WorkspaceTopNav to render injected actions. */
export const usePageHeaderActionsSlot = () => useContext(PageHeaderActionsReadContext);

/** Used by pages to inject actions into WorkspaceTopNav. */
export const usePageHeaderActions = () => useContext(PageHeaderActionsWriteContext);
