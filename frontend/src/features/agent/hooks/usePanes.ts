import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { useMediaQuery } from "@/shared/hooks";
import { useAgentPane, type PaneName } from "../contexts/agentSession";
import { useWorkspaceLocation } from "./useWorkspaceLocation";

/** Only one pane fits up to this width, at which `AppShell` gets its drawer too. The styles follow this hook. */
const ONE_PANE = "(max-width: 672px)";

/** For the section of the question on screen, which takes the focus when nothing in it does. */
export const QUESTION_PANEL = { "data-question-panel": "" };
const QUESTION = "[data-question-panel]";

/** Whether the focus is still where a decision left it: on its question, or lost with its button. */
export function isFocusLeft(): boolean {
  const focused = document.activeElement;
  return focused === null || focused === document.body || focused.matches(QUESTION);
}

/** Whether this is something to type in. */
export const isTextField = (element: Element | null): element is HTMLTextAreaElement | HTMLInputElement =>
  element !== null && element.matches('textarea, input:not([type="radio"], [type="checkbox"])');

/** How long a press can still be meant for what was on screen before. */
export const SETTLE_MS = 400;

export interface Panes {
  /** There is room for one pane only. */
  isSingle: boolean;
  folded: boolean;
  fold(): void;
  shown: Record<PaneName, boolean>;
  workspaceRef: RefObject<HTMLElement | null>;
  /** The messages, which scroll. */
  readingRef: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** When the input last took the focus without the teacher going there. */
  movedAtRef: RefObject<number>;
  /** To be called for the pane that takes the focus: it stays when there is room for one only. */
  enter(pane: PaneName): void;
  /** The same as `shown`, for what runs after the render. */
  isWorkspaceShown(): boolean;
  isInputFocused(): boolean;
  /** For what the teacher wants to see there. A workspace that was hidden takes the focus. */
  showWorkspace(target?: WorkspaceTarget): void;
  /** Goes back to where the teacher left the conversation. */
  showConversation(): void;
  showInput(): void;
}

export interface WorkspaceTarget {
  /** The exam that is about to open; the focus waits for it. */
  examId?: string;
  /** Moves the focus, instead of the question taking it. */
  focus?(): void;
}

/** A pane to go to. What is not on screen yet cannot take the focus. */
interface Arrival extends WorkspaceTarget {
  pane: PaneName;
}

/**
 * Which pane is on screen when there is only room for one. Only what the
 * teacher does changes that; the page keeps both panes mounted.
 */
export function usePanes(): Panes & { expanded: boolean; expand(): void } {
  const isSingle = useMediaQuery(ONE_PANE);
  const { route, questionId } = useWorkspaceLocation();
  const examId = route?.contestId ?? (route ? route.kind : null);
  const navigationType = useNavigationType();
  const [keptPane, setPane] = useAgentPane();
  // Direct editor links still open the workspace. Drawer links keep the same scope but start in chat.
  const { hash } = useLocation();
  const fromDrawer = route?.kind === "exam" && !questionId && hash === "#conversation";
  const initialPane = !fromDrawer && (questionId || route?.kind === "exam") ? "workspace" : "conversation";
  const pane = keptPane ?? initialPane;
  const workspaceRef = useRef<HTMLElement>(null);
  const readingRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const movedAtRef = useRef(-Infinity);

  // Full-screen review and split view share the editor, the selection and its save barrier.
  const [expanded, setExpanded] = useState(route?.kind === "exam" && !!route.papersOnly);
  // The pane can change before the router commits a newly opened library.
  if (expanded && examId === null && pane === "conversation") setExpanded(false);
  const [foldedExam, setFoldedExam] = useState<string | null>(null);
  if (foldedExam !== null && foldedExam !== examId) setFoldedExam(null);
  const folded = !isSingle && foldedExam !== null && foldedExam === examId;
  const hasWorkspace = examId !== null && (isSingle ? pane === "workspace" : !folded);
  const shown = { workspace: hasWorkspace, conversation: (!isSingle && !expanded) || !hasWorkspace };
  const latest = { isSingle, shown };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  const previousExamRef = useRef<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    const previous = previousExamRef.current;
    if (previous === examId) return;
    previousExamRef.current = examId;
    // The next exam can be one that the assistant opens.
    if (examId === null) setPane("conversation");
    // The page was opened with this exam, or took the place of another page.
    else if (previous === undefined) setPane((current) => current ?? initialPane);
    // Forward: only the teacher goes through the history.
    else if (previous === null && navigationType === "POP") setPane(fromDrawer ? "conversation" : "workspace");
  }, [examId, fromDrawer, initialPane, navigationType, setPane]);

  const [arrival, setArrival] = useState<Arrival | null>(null);
  const startedRef = useRef<Arrival | null>(null);
  const doneRef = useRef<Arrival | null>(null);
  // After every render, as the exam and its question can come later than the pane.
  useLayoutEffect(() => {
    if (arrival === null || doneRef.current === arrival) return;
    if (arrival.examId !== undefined && arrival.examId !== examId) return;
    if (pane === arrival.pane && !shown[pane]) return;
    const root = workspaceRef.current;
    const question = root?.querySelector<HTMLElement>(QUESTION);
    const focused = document.activeElement;
    // Until its question is there, the pane itself has the focus, unless the teacher moves it.
    const isMoved = startedRef.current === arrival && focused !== root && focused !== document.body;
    startedRef.current = arrival;
    if (pane !== arrival.pane || arrival.focus || question || isMoved) doneRef.current = arrival;
    if (pane !== arrival.pane || isMoved) return;
    if (arrival.focus) arrival.focus();
    else (question ?? root)?.focus({ preventScroll: true });
  });

  const openerRef = useRef<Element | null>(null);

  const enter = useCallback(
    (entered: PaneName) => {
      // With one pane on screen, only a dialog of the other can take the focus.
      if (!latestRef.current.isSingle) setPane(entered);
    },
    [setPane],
  );

  const isWorkspaceShown = useCallback(() => latestRef.current.shown.workspace, []);
  const isInputFocused = useCallback(
    () => inputRef.current !== null && document.activeElement === inputRef.current,
    [],
  );

  const showWorkspace = useCallback(
    (target?: WorkspaceTarget) => {
      const { isSingle, shown } = latestRef.current;
      if (shown.workspace) {
        target?.focus?.();
        return;
      }
      setFoldedExam(null);
      setPane("workspace");
      if (!isSingle && !target?.focus) return;
      openerRef.current = document.activeElement;
      setArrival({ pane: "workspace", ...target });
    },
    [setPane],
  );

  const showConversation = useCallback(() => {
    setExpanded(false);
    const focus = () => {
      const opener = openerRef.current;
      openerRef.current = null;
      // Not the input: the keyboard of a phone would cover the conversation.
      if (opener instanceof HTMLElement && opener !== inputRef.current) opener.focus({ preventScroll: true });
      if (document.activeElement !== opener || opener === document.body) {
        readingRef.current?.focus({ preventScroll: true });
      }
    };
    setPane("conversation");
    setArrival({ pane: "conversation", focus });
  }, [setPane]);

  const showInput = useCallback(() => {
    setExpanded(false);
    const focus = () => {
      const wasFocused = isInputFocused();
      inputRef.current?.focus({ preventScroll: true });
      if (!wasFocused && isInputFocused()) movedAtRef.current = performance.now();
    };
    setPane("conversation");
    if (latestRef.current.shown.conversation) focus();
    else setArrival({ pane: "conversation", focus });
  }, [isInputFocused, setPane]);

  return {
    isSingle,
    folded,
    expanded,
    expand() {
      setExpanded(true);
      setPane("workspace");
      setFoldedExam(null);
    },
    fold() {
      setExpanded(false);
      setFoldedExam(examId);
      setPane("conversation");
    },
    shown,
    workspaceRef,
    readingRef,
    inputRef,
    movedAtRef,
    enter,
    isWorkspaceShown,
    isInputFocused,
    showWorkspace,
    showConversation,
    showInput,
  };
}
