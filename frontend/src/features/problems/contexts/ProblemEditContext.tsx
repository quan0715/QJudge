import React, {
  createContext,
  useContext,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { useFormContext } from "react-hook-form";
import {
  useAutoSave,
  type FieldSaveState,
  type UseAutoSaveReturn,
  type ProblemSaveTarget,
} from "@/features/problems/hooks/useAutoSave";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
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

const ProblemEditContext = createContext<ProblemEditContextValue | null>(null);

/**
 * ProblemEditProvider props
 */
type ProblemEditProviderProps = ProblemSaveTarget & {
  children: ReactNode;
  onSaved?: () => void;
};

export const ProblemEditProvider: React.FC<ProblemEditProviderProps> = ({
  children,
  onSaved,
  ...saveTarget
}) => {
  const { trigger, getValues } = useFormContext<ProblemFormSchema>();

  // Auto-save hook - pass getFormValues for translation merging
  const autoSave = useAutoSave({
    ...saveTarget,
    onSaveSuccess: onSaved,
    debounceMs: 1500,
    getFormValues: () => getValues() as unknown as Record<string, unknown>,
  });

  /**
   * Handle field change with debounced auto-save
   */
  const handleFieldChange = useCallback(
    (fieldPath: string, value: unknown) => {
      // Trigger validation for the field
      trigger(fieldPath as keyof ProblemFormSchema);
      // Debounced save
      autoSave.debouncedSaveField(fieldPath, value);
    },
    [autoSave, trigger]
  );

  /**
   * Handle field blur with immediate auto-save
   */
  const handleFieldBlur = useCallback(
    async (fieldPath: string, value: unknown) => {
      // Cancel any pending debounced save
      autoSave.cancelPendingSave(fieldPath);
      // Trigger validation
      const isValid = await trigger(fieldPath as keyof ProblemFormSchema);
      // Only save if valid
      if (isValid) {
        autoSave.saveField(fieldPath, value);
      }
    },
    [autoSave, trigger]
  );

  /**
   * Get save state for a field
   */
  const getFieldSaveState = useCallback(
    (fieldPath: string): FieldSaveState | undefined => {
      return autoSave.fieldStates[fieldPath];
    },
    [autoSave.fieldStates]
  );

  const value = useMemo(
    (): ProblemEditContextValue => ({
      autoSave,
      handleFieldChange,
      handleFieldBlur,
      getFieldSaveState,
    }),
    [
      autoSave,
      handleFieldChange,
      handleFieldBlur,
      getFieldSaveState,
    ]
  );

  return (
    <ProblemEditContext.Provider value={value}>
      {children}
    </ProblemEditContext.Provider>
  );
};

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
