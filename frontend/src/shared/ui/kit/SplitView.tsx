import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import styles from "./SplitView.module.scss";

type SplitViewProps = {
  start: ReactNode;
  end: ReactNode;
  /** horizontal: the sides sit left and right; vertical: top and bottom. */
  orientation?: "horizontal" | "vertical";
  /** Names the separator for assistive tech, e.g. "調整題目區寬度". */
  label: string;
  /** Keeps the share across visits; without it the share resets on every mount. */
  storageKey?: string;
  /** The start side's share of the width to begin with, 0–1. */
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  className?: string;
};

const KEY_STEP = 0.02;

function readStored(key: string | undefined, fallback: number) {
  if (!key) return fallback;
  try {
    const stored = Number(localStorage.getItem(key));
    if (stored > 0 && stored < 1) return stored;
  } catch {
    /* storage may be disabled */
  }
  return fallback;
}

/**
 * Two sides with a draggable separator between them: a 1px rule that thickens on hover, moved by pointer or by
 * the arrow keys. The one split every answering screen shares, paper and coding alike. The sides keep a share
 * of the box, not pixels, so a resized window keeps the balance. Layout below the caller's own breakpoint is the
 * caller's: it can stack the sides and set `--qj-split-handle: none`.
 */
export function SplitView({
  start,
  end,
  orientation = "horizontal",
  label,
  storageKey,
  defaultRatio = 0.5,
  minRatio = 0.25,
  maxRatio = 0.75,
  className,
}: SplitViewProps) {
  const vertical = orientation === "vertical";
  const [ratio, setRatio] = useState(() => Math.min(maxRatio, Math.max(minRatio, readStored(storageKey, defaultRatio))));
  const root = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const change = useCallback(
    (next: number) => {
      const value = Math.round(Math.min(maxRatio, Math.max(minRatio, next)) * 100) / 100;
      setRatio(value);
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, String(value));
      } catch {
        /* storage may be disabled */
      }
    },
    [maxRatio, minRatio, storageKey],
  );

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    stopDrag.current?.();
    const { cursor, userSelect } = document.body.style;
    document.body.style.cursor = vertical ? "row-resize" : "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (move: globalThis.PointerEvent) => {
      const box = root.current?.getBoundingClientRect();
      if (!box) return;
      if (vertical) {
        if (box.height > 0) change((move.clientY - box.top) / box.height);
      } else if (box.width > 0) change((move.clientX - box.left) / box.width);
    };
    const stop = () => {
      document.body.style.cursor = cursor;
      document.body.style.userSelect = userSelect;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", stop);
      stopDrag.current = null;
    };
    stopDrag.current = stop;
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", stop);
    document.addEventListener("pointercancel", stop);
  };

  const keyDown = (event: KeyboardEvent) => {
    const next: Record<string, number> = {
      [vertical ? "ArrowUp" : "ArrowLeft"]: ratio - KEY_STEP,
      [vertical ? "ArrowDown" : "ArrowRight"]: ratio + KEY_STEP,
      Home: minRatio,
      End: maxRatio,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    change(next[event.key]);
  };

  const style = {
    "--qj-split-start": ratio + "fr",
    "--qj-split-end": 1 - ratio + "fr",
    "--qj-split-at": ratio * 100 + "%",
  } as CSSProperties;

  return (
    <div ref={root} className={[styles.root, className].filter(Boolean).join(" ")} style={style} data-orientation={orientation}>
      {start}
      <div
        className={styles.handle}
        role="separator"
        aria-orientation={vertical ? "horizontal" : "vertical"}
        aria-label={label}
        aria-valuemin={Math.round(minRatio * 100)}
        aria-valuemax={Math.round(maxRatio * 100)}
        aria-valuenow={Math.round(ratio * 100)}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={keyDown}
      />
      {end}
    </div>
  );
}
