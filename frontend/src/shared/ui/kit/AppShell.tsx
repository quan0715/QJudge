import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import { Menu } from "@carbon/icons-react";
import {
  AppShellDrawerContext,
  useAppShellDrawer,
  type AppShellDrawerContextValue,
} from "./AppShellDrawerContext";
import {
  AppShellSidePanelContext,
  useAppShellSidePanel,
  type AppShellSidePanelResize,
  type AppShellSidePanelValue,
} from "./AppShellSidePanelContext";
import { ToolbarDivider, ToolbarSegment } from "./FlushToolbar";
import styles from "./AppShell.module.scss";

const NARROW_QUERY = "(max-width: 672px)";

function subscribeNarrow(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getNarrowSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(NARROW_QUERY).matches;
}

/** Flush toolbar hamburger button shown only on narrow screens when `AppShell` mounts a mobile drawer. */
export function AppShellMenuButton({ label = "開啟選單" }: { label?: string }) {
  const { narrow, open, hasDrawer, drawerId, menuRef, openDrawer } = useAppShellDrawer();
  if (!narrow || !hasDrawer) return null;
  return (
    <>
      <ToolbarSegment
        buttonRef={menuRef}
        square
        aria-label={label}
        aria-expanded={open}
        aria-controls={drawerId}
        onClick={openDrawer}
      >
        <Menu size={18} aria-hidden="true" />
      </ToolbarSegment>
      <ToolbarDivider />
    </>
  );
}

/**
 * Docks a panel (such as the AI assistant) beside the main card of every `AppShell` below it.
 * Pass `content={null}` to close it. The column starts at the centre of the gutter, so its
 * content draws the divider on its left edge and sets its own card 6px in.
 */
export function AppShellSidePanel({
  label,
  content,
  width,
  minWidth,
  maxWidth,
  onResize,
  children,
}: AppShellSidePanelResize & { label: string; content: ReactNode; children: ReactNode }) {
  const value = useMemo(
    () => (content ? { label, content, width, minWidth, maxWidth, onResize } : null),
    [content, label, maxWidth, minWidth, onResize, width],
  );
  return <AppShellSidePanelContext.Provider value={value}>{children}</AppShellSidePanelContext.Provider>;
}

export function AppShell({
  topBar,
  mobileDrawer,
  mobileDrawerLabel = "導覽選單",
  children,
}: {
  topBar: ReactNode;
  mobileDrawer?: ReactNode;
  mobileDrawerLabel?: string;
  children: ReactNode;
}) {
  const narrow = useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false);
  const hasDrawer = Boolean(mobileDrawer);
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const swipeFrom = useRef<number | null>(null);

  const drawerOpen = narrow && hasDrawer && open;
  const sidePanel = useAppShellSidePanel();
  const side = narrow ? null : sidePanel;

  const openDrawer = useCallback(() => {
    if (narrow && hasDrawer) setOpen(true);
  }, [hasDrawer, narrow]);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => {
      menuRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const frame = requestAnimationFrame(() => {
      asideRef.current?.querySelector<HTMLElement>("a, button:not([disabled])")?.focus();
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
    };
  }, [close, drawerOpen]);

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!narrow || !hasDrawer) return;
    const x = event.touches[0]?.clientX ?? 0;
    swipeFrom.current = drawerOpen || x < 24 ? x : null;
  };

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (!narrow || !hasDrawer || from === null) return;
    const dx = (event.changedTouches[0]?.clientX ?? from) - from;
    if (!drawerOpen && dx > 60) setOpen(true);
    else if (drawerOpen && dx < -60) close();
  };

  const contextValue = useMemo<AppShellDrawerContextValue>(
    () => ({ narrow, open: drawerOpen, hasDrawer, drawerId, menuRef, openDrawer, close }),
    [close, drawerId, drawerOpen, hasDrawer, narrow, openDrawer],
  );

  return (
    <AppShellDrawerContext.Provider value={contextValue}>
      <div
        className={styles.shell}
        data-drawer={drawerOpen ? "true" : undefined}
        data-side-panel={side ? "true" : undefined}
        onTouchStart={narrow && hasDrawer ? onTouchStart : undefined}
        onTouchEnd={narrow && hasDrawer ? onTouchEnd : undefined}
      >
        {drawerOpen && (
          <button
            type="button"
            className={styles.scrim}
            aria-label="關閉選單"
            onClick={close}
          />
        )}
        {narrow && mobileDrawer && (
          <aside
            ref={asideRef}
            id={drawerId}
            className={styles.drawer}
            aria-label={mobileDrawerLabel}
            data-open={drawerOpen ? "true" : "false"}
            inert={!drawerOpen}
            aria-hidden={!drawerOpen}
          >
            {mobileDrawer}
          </aside>
        )}
        <div className={styles.viewport} inert={drawerOpen}>
          {topBar}
          <main className={styles.panel}>{children}</main>
        </div>
        {side && <SidePanel side={side} />}
      </div>
    </AppShellDrawerContext.Provider>
  );
}

const RIGHT_MARGIN = 12;
const HALF_GUTTER = 6;
const KEY_STEP = 16;

/** The docked column. Its left edge is the gutter centre, where the resize handle sits. */
function SidePanel({ side }: { side: AppShellSidePanelValue }) {
  const { label, content, width, minWidth = 320, maxWidth = 640, onResize } = side;
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  const clamp = (next: number) => Math.round(Math.min(maxWidth, Math.max(minWidth, next)));

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onResize) return;
    event.preventDefault();
    stopDrag.current?.();
    const { cursor, userSelect } = document.body.style;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (move: PointerEvent) => {
      const viewport = document.documentElement.clientWidth;
      onResize(clamp(viewport - RIGHT_MARGIN - HALF_GUTTER - move.clientX));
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

  const resizable = Boolean(onResize) && width !== undefined;
  const style = width === undefined ? undefined : ({ "--qj-side-panel-width": `${width}px` } as CSSProperties);

  return (
    <aside className={styles.side} aria-label={label} style={style}>
      {resizable && (
        <div
          className={styles.resizeHandle}
          role="separator"
          aria-orientation="vertical"
          aria-label="調整面板寬度"
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={startDrag}
          onKeyDown={(event) => {
            const next: Record<string, number> = {
              ArrowLeft: (width ?? 0) + KEY_STEP,
              ArrowRight: (width ?? 0) - KEY_STEP,
              Home: minWidth,
              End: maxWidth,
            };
            if (!(event.key in next)) return;
            event.preventDefault();
            onResize?.(clamp(next[event.key]));
          }}
        />
      )}
      {content}
    </aside>
  );
}
