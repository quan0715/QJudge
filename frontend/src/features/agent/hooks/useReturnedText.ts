import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useAgentDraft, useAgentSession } from "../contexts/agentSession";
import { putBack } from "../domain/messageQueue";

/** Counted from the end, which stays the same when text comes in front. */
interface Selection {
  /** What the input held then; the selection is set again once that has changed. */
  value: string;
  start: number;
  end: number;
  direction: HTMLTextAreaElement["selectionDirection"];
}

/**
 * How long a composition goes on after its end is reported. With Zhuyin, one
 * Enter takes the word and the next one sends it. Safari on macOS reports the
 * end before the press on the button that caused it, and Firefox the final text
 * only after the end.
 */
const COMPOSITION_GRACE_MS = 400;

/**
 * Whether a mouse button is down on what gets the handler. It stays true until
 * the click that may follow has been handled. A finger does not count while it
 * is down: a touch reports its mouse events all at once when it is lifted.
 */
function usePress() {
  const [isPressed, setIsPressed] = useState(false);

  useEffect(() => {
    if (!isPressed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      timer ??= setTimeout(() => setIsPressed(false));
    };
    // A release outside the window or on a disabled button may not be reported.
    const onMouseMove = (event: MouseEvent) => {
      if (event.buttons === 0) release();
    };
    const releases = ["mouseup", "dragend", "contextmenu", "blur"];
    releases.forEach((name) => window.addEventListener(name, release));
    window.addEventListener("mousemove", onMouseMove);
    return () => {
      clearTimeout(timer);
      releases.forEach((name) => window.removeEventListener(name, release));
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [isPressed]);

  return { isPressed, onMouseDown: () => setIsPressed(true) };
}

/**
 * Puts text that comes back in front of the draft. The teacher may be typing:
 * the selection stays in the own text, and a composition is finished first. Nor
 * does it come while the draft is being sent, or a button is pressed that may
 * send it: only what the teacher saw then may go out. Give `input` to the input
 * and `buttons` to what holds the buttons.
 */
export function useReturnedText(inputRef: RefObject<HTMLTextAreaElement | null>, isSubmitting: boolean) {
  const { returned } = useAgentSession();
  const [draft, setDraft] = useAgentDraft();
  const text = useSyncExternalStore(returned.subscribe, returned.getSnapshot);
  const [isComposing, setIsComposing] = useState(false);
  const { isPressed, onMouseDown } = usePress();
  const mustWait = isComposing || isPressed || isSubmitting;
  const selectionRef = useRef<Selection | null>(null);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(endTimerRef.current), []);
  const endComposition = () => {
    clearTimeout(endTimerRef.current);
    endTimerRef.current = setTimeout(() => setIsComposing(false), COMPOSITION_GRACE_MS);
  };

  useLayoutEffect(() => {
    if (text === null || mustWait) return;
    const own = returned.take();
    if (own === null) return;
    const input = inputRef.current;
    if (input) {
      const { value, selectionStart, selectionEnd, selectionDirection } = input;
      const isBlank = value.trim() === "";
      selectionRef.current = {
        value,
        start: isBlank ? 0 : value.length - selectionStart,
        end: isBlank ? 0 : value.length - selectionEnd,
        direction: selectionDirection,
      };
    }
    setDraft((current) => putBack(own, current));
  }, [inputRef, mustWait, returned, setDraft, text]);

  useLayoutEffect(() => {
    const input = inputRef.current;
    const selection = selectionRef.current;
    if (!input || !selection || input.value === selection.value) return;
    selectionRef.current = null;
    // Some browsers move the focus along with the selection.
    if (document.activeElement !== input) return;
    const { length } = input.value;
    input.setSelectionRange(length - selection.start, length - selection.end, selection.direction);
  }, [draft, inputRef]);

  return {
    input: {
      onCompositionStart() {
        clearTimeout(endTimerRef.current);
        setIsComposing(true);
      },
      onCompositionEnd: endComposition,
      // Not every browser reports the end of a composition that is broken off this way.
      onBlur: endComposition,
    },
    buttons: { onMouseDown },
  };
}
