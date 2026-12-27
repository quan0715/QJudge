import { createContext, useContext } from "react";
import type { Workbench } from "../../hooks/useWorkspaceLocation";

export interface WorkbenchActions {
  route: Workbench | null;
  label?: string;
  configure(id: string | null, classroom?: string | null): void;
  design(id: string, question?: string): void;
}

export const WorkbenchContext = createContext<WorkbenchActions | null>(null);
export const useWorkbench = () => useContext(WorkbenchContext);
