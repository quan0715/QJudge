import { useCallback, useLayoutEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

export type Workbench =
  | { kind: "exam"; contestId: string | null; classroomId: string | null; papersOnly?: boolean }
  | { kind: "paper"; contestId: string; questionId: string | null };

export function readWorkbench(params: URLSearchParams): Workbench | null {
  const contestId = params.get("exam") || null;
  if (params.get("workbench") === "papers") {
    return { kind: "exam", contestId: null, classroomId: params.get("classroom") || null, papersOnly: true };
  }
  if (params.get("workbench") === "exam") {
    return { kind: "exam", contestId, classroomId: params.get("classroom") || null };
  }
  return contestId ? { kind: "paper", contestId, questionId: params.get("question") || null } : null;
}

const clearPanel = { workbench: null, classroom: null, tab: null };
const EXAM = "exam";
const QUESTION = "question";

/** The exam and question in the address, so that a reload comes back to them. */
export function useWorkspaceLocation() {
  const [params, setParams] = useSearchParams();
  // Callers may write after waiting for a save; the address is then no longer the one they saw.
  const latestRef = useRef({ params, setParams });
  useLayoutEffect(() => {
    latestRef.current = { params, setParams };
  }, [params, setParams]);

  const write = useCallback((values: Record<string, string | null>, replace: boolean) => {
    const latest = latestRef.current;
    const next = new URLSearchParams(latest.params);
    for (const [name, value] of Object.entries(values)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    latest.params = next;
    latest.setParams(next, { replace });
  }, []);

  const open = useCallback(
    (examId: string, questionId: string | null = null) => {
      // A step in the history, so that Back closes the exam before it leaves the page.
      const current = readWorkbench(latestRef.current.params);
      const reopening = current?.kind === "paper" && current.contestId === examId;
      const explicit = latestRef.current.params.has("workbench");
      write({ ...clearPanel, workbench: explicit ? "paper" : null, [EXAM]: examId, [QUESTION]: questionId }, reopening);
    },
    [write],
  );
  const select = useCallback((questionId: string | null) => write({ [QUESTION]: questionId }, true), [write]);
  const close = useCallback(() => write({ ...clearPanel, [EXAM]: null, [QUESTION]: null }, true), [write]);

  const configure = useCallback((id: string | null, classroom: string | null = null) => {
    write({ workbench: "exam", classroom, tab: null, [EXAM]: id, [QUESTION]: null }, false);
  }, [write]);
  const listPapers = useCallback((classroom: string | null = null) => {
    write({ ...clearPanel, workbench: "papers", classroom, [EXAM]: null, [QUESTION]: null }, false);
  }, [write]);
  const selectClassroom = useCallback((classroom: string) => write({ classroom }, true), [write]);
  const route = readWorkbench(params);
  return {
    route,
    explicitWorkbench: !!route && params.has("workbench"),
    examId: route?.kind === "paper" ? route.contestId : null,
    questionId: route?.kind === "paper" ? route.questionId : null,
    configure, listPapers, selectClassroom, open, select, close,
  };
}
