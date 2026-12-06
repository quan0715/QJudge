import { createContext, useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ExamStep } from "../../domain/examLifecycle";

type Flush = () => Promise<void>;
export const ExamWorkspaceSlots = createContext<{
  actionHost: HTMLElement | null;
  registerBeforeLeave: (flush: Flush | undefined) => () => void;
  /** Null opens the exam's overview. */
  requestStep: (step: ExamStep | null) => void;
  /** Opens one student in the drawer; the order is the list they were picked from, for moving to the next. */
  openStudent?: (studentId: string, order?: readonly string[]) => void;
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

export function useOpenStudent() {
  return useContext(ExamWorkspaceSlots)?.openStudent;
}
