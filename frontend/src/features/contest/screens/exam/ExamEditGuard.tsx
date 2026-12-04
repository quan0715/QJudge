import { useRef, type ReactNode, type SyntheticEvent } from "react";
import styles from "./ExamWorkspaceScreen.module.scss";

// Controls that change the exam. Navigation inside a step (nav, tabs, links, data-navigation) does not.
const EDIT_TARGETS = [
  "input", "textarea", "select", "button", "label", "[contenteditable='']", "[contenteditable='true']",
  "[draggable='true']", "[data-drag-handle]", "[role='button']", "[role='switch']", "[role='checkbox']", "[role='radio']",
  "[role='combobox']", "[role='spinbutton']", "[role='slider']", "[role='menuitem']",
].join(",");
const VIEW_TARGETS = "[data-navigation], nav, [role='navigation'], [role='tab'], a[href]";
const FREE_KEYS = new Set(["Tab", "Escape", "Shift", "Control", "Alt", "Meta", "CapsLock"]);

function editTarget(target: EventTarget, root: HTMLElement | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const hit = target.closest<HTMLElement>(EDIT_TARGETS);
  if (!hit || !root?.contains(hit)) return null;
  // The innermost control wins: a drag handle inside a navigation row still edits.
  const view = target.closest(VIEW_TARGETS);
  return view && (view === hit || hit.contains(view)) ? null : hit;
}

/**
 * Lets the teacher read an edit step freely and reports the first attempt to change it.
 * While active, edits and drags are held back until `onAttempt` is resolved by the caller.
 */
export function ExamEditGuard({ active, onAttempt, children }: {
  active: boolean;
  onAttempt: (target: HTMLElement) => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const hold = (event: SyntheticEvent, target: HTMLElement | null) => {
    if (!active || !target) return;
    event.preventDefault();
    event.stopPropagation();
    onAttempt(target);
  };
  const stopDrag = (event: SyntheticEvent) => { if (active) event.stopPropagation(); };
  return <div ref={root} className={styles.editGuard}
    onPointerDownCapture={(event) => hold(event, editTarget(event.target, root.current))}
    onPointerMoveCapture={stopDrag}
    onKeyDownCapture={(event) => { if (!FREE_KEYS.has(event.key)) hold(event, editTarget(event.target, root.current)); }}
    onPasteCapture={(event) => hold(event, editTarget(event.target, root.current))}
    onDropCapture={(event) => hold(event, root.current)}
    onDragStartCapture={(event) => hold(event, root.current)}>
    {children}
  </div>;
}
