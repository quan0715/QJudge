import { createContext, useContext, useLayoutEffect, useRef } from "react";

export interface ExamHandInItem { id: string; label: string; marked?: boolean; state: "answered" | "unanswered" | "notSubmitted" | "judging" | "rejected" }
export interface ExamHandInHandler {
  items: () => ExamHandInItem[];
  jumpTo: (id: string) => void;
  submit: () => Promise<boolean>;
  receiptPath: string;
}

export const HandInContext = createContext({ available: false, open: () => {}, submitting: false });
export const RegisterContext = createContext<((handler: ExamHandInHandler | null) => void) | null>(null);
export const useExamHandIn = () => useContext(HandInContext);

export function useRegisterExamHandIn(handler: ExamHandInHandler | null) {
  const register = useContext(RegisterContext);
  const current = useRef(handler);
  useLayoutEffect(() => { current.current = handler; });
  const active = !!handler;
  useLayoutEffect(() => {
    if (!active || !register) return;
    register({
      items: () => current.current?.items() ?? [],
      jumpTo: id => current.current?.jumpTo(id),
      submit: () => current.current?.submit() ?? Promise.resolve(false),
      get receiptPath() { return current.current!.receiptPath; },
    });
    return () => register(null);
  }, [active, register]);
}
