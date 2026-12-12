import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import styles from "./SeatingWorkbench.module.scss";

type Hint = { text: string; left: number; top: number; below: boolean };

/** One hint outside the scrollable grid, including for cells along its edges. */
export default function SeatWorkspace({ editing, children }: { editing: boolean; children: ReactNode }) {
  const [hint, setHint] = useState<Hint>();
  const clear = () => setHint(undefined);
  useEffect(() => {
    if (!hint) return;
    // A mouse hover can appear before anything in the editor has focus.
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHint(undefined);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [hint]);

  const show = (container: HTMLElement, target: EventTarget, pointer?: { x: number; y: number }) => {
    const item = target instanceof Element && target.closest<HTMLElement>("[data-seat-hint]");
    if (!item || !item.dataset.seatHint || item.matches(":disabled")) return;
    const bounds = container.getBoundingClientRect();
    const box = item.getBoundingClientRect();
    const x = item.dataset.edge === "row" && pointer ? pointer.x : box.left + box.width / 2;
    const column = item.dataset.edge === "column";
    const y = column ? pointer?.y ?? box.top + box.height / 2 : box.top;
    const below = y - bounds.top < 52;
    setHint({
      text: item.dataset.seatHint,
      left: x - bounds.left,
      top: (below ? (column ? y + 16 : box.bottom + 6) : y - 6) - bounds.top,
      below,
    });
  };

  return <div className={styles.workspace} data-monitor={!editing || undefined}
    onPointerOver={event => {
      if (editing && event.pointerType === "mouse" && !event.buttons) {
        show(event.currentTarget, event.target, { x: event.clientX, y: event.clientY });
      }
    }}
    onFocus={event => {
      if (editing && event.target.matches(":focus-visible")) show(event.currentTarget, event.target);
    }}
    onBlur={clear} onPointerOut={clear} onPointerDownCapture={clear} onWheelCapture={clear}
    onKeyDownCapture={event => { if (event.key === "Enter" || event.key === " ") clear(); }}>
    {children}
    {editing && hint && <span role="tooltip" className={styles.hint} data-below={hint.below}
      style={{ "--anchor": `${hint.left}px`, top: hint.top } as CSSProperties}>{hint.text}</span>}
  </div>;
}
