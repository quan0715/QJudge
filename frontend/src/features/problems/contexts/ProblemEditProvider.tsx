import React, { useCallback, useMemo, type ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { useAutoSave, type FieldSaveState, type ProblemSaveTarget } from "@/features/problems/hooks/useAutoSave";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { type ProblemEditContextValue, ProblemEditContext } from "./ProblemEditContext";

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
