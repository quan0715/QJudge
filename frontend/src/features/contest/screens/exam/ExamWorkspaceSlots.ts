import { createContext, useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ExamStep } from "../../domain/examLifecycle";

type Flush = () => Promise<void>;
export const ExamWorkspaceSlots = createContext<{
  actionHost: HTMLElement | null;
  registerBeforeLeave: (flush: Flush | undefined) => () => void;
  /** Null opens the exam's overview. */
  requestStep: (step: ExamStep | null) => void;
} | null>(null);

export function ExamHeaderActions({ children }: { children: ReactNode }) {
  const slots = useContext(ExamWorkspaceSlots);
  if (!slots) return children;
  return slots.actionHost && createPortal(children, slots.actionHost);
}

export function useExamBeforeLeave(flush: Flush | undefined) {
  const register = useContext(ExamWorkspaceSlots)?.registerBeforeLeave;
  useEffect(() => register?.(flush), [register, flush]);
}

export function useRequestExamStep() {
  const slots = useContext(ExamWorkspaceSlots);
  if (!slots) throw new Error("An exam workspace is required for step navigation");
  return slots.requestStep;
}
