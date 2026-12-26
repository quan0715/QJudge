import { createContext, useContext } from "react";
import { type FieldSaveState, type UseAutoSaveReturn } from "@/features/problems/hooks/useAutoSave";

/**
 * ProblemEditContext value
 */
export interface ProblemEditContextValue {
  /** Auto-save functions and state */
  autoSave: UseAutoSaveReturn;
  /** Handle field change with auto-save (debounced) */
  handleFieldChange: (fieldPath: string, value: unknown) => void;
  /** Handle field blur with auto-save (immediate) */
  handleFieldBlur: (fieldPath: string, value: unknown) => void;
  /** Get save state for a field */
  getFieldSaveState: (fieldPath: string) => FieldSaveState | undefined;
}

export const ProblemEditContext = createContext<ProblemEditContextValue | null>(null);

/**
 * Hook to access ProblemEditContext
 */
export function useProblemEdit(): ProblemEditContextValue {
  const context = useContext(ProblemEditContext);
  if (!context) {
    throw new Error("useProblemEdit must be used within ProblemEditProvider");
  }
  return context;
}

export default ProblemEditContext;
