import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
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
import { createPortal } from "react-dom";
import { MenuIcon as Menu, SidePanelClose, SidePanelOpen } from "@popcornt/ui";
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
import { AppShellSecondaryContext, type AppShellSecondaryValue } from "./AppShellSecondaryContext";
import { AppShellSidebarContext, type AppShellSidebarValue } from "./AppShellSidebarContext";
import { ToolbarDivider, ToolbarSegment } from "./FlushToolbar";
import styles from "./AppShell.module.scss";

const NARROW_QUERY = "(max-width: 672px)";
const ROOMY_QUERY = "(min-width: 1280px)";
const SIDEBAR_KEY = "edu_sidebar_collapsed";

/** Saved choice, or collapsed by default on screens under 1280px. */
function initialCollapsed() {
  if (typeof window === "undefined") return false;
  const saved = window.localStorage.getItem(SIDEBAR_KEY);
  if (saved === "true" || saved === "false") return saved === "true";
  return typeof window.matchMedia === "function" && !window.matchMedia(ROOMY_QUERY).matches;
}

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
        <Menu size={16} aria-hidden="true" />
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

/**
 * A workbench's own list, such as its questions, shown as the sidebar's second level on the
 * canvas beside it. The sidebar folds to icons while it is there. Mobile drawers can mount it via setSecondaryHost.
 * Without a target the list stays where the workbench put it.
 */
export function AppShellSecondary({ children }: { children: ReactNode }) {
  const slot = useContext(AppShellSecondaryContext);
  const register = slot?.register;
  useLayoutEffect(() => register?.(), [register]);
  return slot?.host ? createPortal(children, slot.host) : <>{children}</>;
}

export function AppShell({
  topBar,
  sidebar,
  sidebarLabel = "導覽",
  sidebarBrand,
  rail,
  railLabel = "工具",
  defaultCollapsed,
  flush = false,
  compactSidebar = false,
  mobileDrawer: drawerContent,
  mobileDrawerLabel,
  children,
}: {
  /** The bar above the card. With a sidebar it only shows on phones, after the menu button. */
  topBar?: ReactNode;
  /** All navigation, on the canvas left of the main card from top to bottom, with its own collapse toggle. */
  sidebar?: ReactNode;
  sidebarLabel?: string;
  /** Shown at the top of the open sidebar, before the toggle. */
  sidebarBrand?: ReactNode;
  rail?: ReactNode;
  railLabel?: string;
  defaultCollapsed?: boolean;
  /** Workbenches may own the fold state or use an unsaved local toggle. */
  compactSidebar?: boolean | { collapsed: boolean; onToggle: () => void };
  /** Edge-to-edge desktop panels, with the toggle at the leading corner. */
  flush?: boolean;
  mobileDrawer?: ReactNode;
  mobileDrawerLabel?: string;
  children: ReactNode;
}) {
  const narrow = useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false);
  const [secondaryCount, setSecondaryCount] = useState(0);
  const [secondaryHost, setSecondaryHost] = useState<HTMLElement | null>(null);
  const registerSecondary = useCallback(() => {
    setSecondaryCount((count) => count + 1);
    return () => setSecondaryCount((count) => count - 1);
  }, []);
  // Phones have no room beside the card, so the sidebar becomes the drawer.
  const mobileDrawer = drawerContent ?? sidebar;
  const drawerLabel = mobileDrawerLabel ?? (drawerContent ? "導覽選單" : sidebarLabel);
  const hasDrawer = Boolean(mobileDrawer);
  const [savedCollapsed, setSavedCollapsed] = useState(() => compactSidebar ? true : initialCollapsed());
  // A toggle on a workbench lasts until the teacher leaves it.
  const secondary = Boolean(sidebar) && !narrow && secondaryCount > 0;
  const controlled = typeof compactSidebar === "object" ? compactSidebar : null;
  const folded = Boolean(compactSidebar) || secondary;
  const [compact, setCompact] = useState({ active: folded, override: null as boolean | null });
  if (compact.active !== folded) setCompact({ active: folded, override: null });
  const compactOverride = compact.active === folded ? compact.override : null;
  const collapsed = controlled?.collapsed ?? (folded ? compactOverride ?? defaultCollapsed ?? true : savedCollapsed);
  // The content cascades in only after a toggle, not on every page load.
  const [toggled, setToggled] = useState(false);
  const toggleSidebar = useCallback(() => {
    setToggled(true);
    if (controlled) return controlled.onToggle();
    if (folded) {
      setCompact({ active: true, override: !collapsed });
      return;
    }
    setSavedCollapsed(!collapsed);
    window.localStorage.setItem(SIDEBAR_KEY, String(!collapsed));
  }, [collapsed, controlled, folded]);
  const docked = Boolean(sidebar) && !narrow;
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const swipeFrom = useRef<number | null>(null);

  const drawerOpen = narrow && hasDrawer && open;
  const sidePanel = useAppShellSidePanel();
  const side = useDockedSidePanel(narrow ? null : sidePanel);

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

  const sidebarValue = useMemo<AppShellSidebarValue>(
    // In the drawer the sidebar always shows in full.
    () => ({ hasSidebar: Boolean(sidebar), collapsed: docked && collapsed, toggle: toggleSidebar }),
    [collapsed, docked, sidebar, toggleSidebar],
  );

  const hasDrawerList = narrow && secondaryCount > 0;
  const contextValue = useMemo<AppShellDrawerContextValue>(
    () => ({
      narrow, open: drawerOpen, hasDrawer, drawerId, menuRef, openDrawer, close,
      hasSecondary: hasDrawerList, setSecondaryHost,
    }),
    [close, drawerId, drawerOpen, hasDrawer, narrow, openDrawer, hasDrawerList],
  );

  const secondaryValue = useMemo<AppShellSecondaryValue>(
    () => ({ host: secondary || narrow ? secondaryHost : null, register: registerSecondary }),
    [registerSecondary, secondary, narrow, secondaryHost],
  );

  return (
    <AppShellSecondaryContext.Provider value={secondaryValue}>
    <AppShellDrawerContext.Provider value={contextValue}>
      <AppShellSidebarContext.Provider value={sidebarValue}>
      <div
        className={styles.shell}
        data-flush={(flush && docked) || undefined}
        data-rail={docked && rail ? true : undefined}
        data-sidebar={sidebar ? (docked && collapsed ? "collapsed" : "expanded") : undefined}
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
            aria-label={drawerLabel}
            data-open={drawerOpen ? "true" : "false"}
            inert={!drawerOpen}
            aria-hidden={!drawerOpen}
          >
            {mobileDrawer}
            {rail && <nav aria-label={railLabel} className={styles.drawerRail}>{rail}</nav>}
          </aside>
        )}
        <div className={docked ? styles.viewport + " " + styles.body : styles.viewport} inert={drawerOpen}>
          {docked ? (
            <nav className={styles.sidebar} aria-label={sidebarLabel} data-motion={toggled || undefined}>
              <div className={styles.sidebarHead}>
                {!collapsed && sidebarBrand}
                <button
                  type="button"
                  className={styles.sidebarToggle}
                  aria-label={collapsed ? "展開側欄" : "收合側欄"}
                  aria-expanded={!collapsed}
                  title={collapsed ? "展開側欄" : "收合側欄"}
                  onClick={toggleSidebar}
                >
                  {collapsed
                    ? <SidePanelOpen size={16} aria-hidden="true" />
                    : <SidePanelClose size={16} aria-hidden="true" />}
                </button>
              </div>
              {sidebar}
            </nav>
          ) : sidebar ? (
            <div className={styles.strip}>
              <AppShellMenuButton />
              <div className={styles.stripBar}>{topBar}</div>
            </div>
          ) : topBar}
          {secondary && <div ref={setSecondaryHost} className={styles.secondary} />}
          <main className={styles.panel}>{children}</main>
        </div>
        {side && <SidePanel side={side} flush={flush} />}
        {docked && rail && <nav aria-label={railLabel} className={styles.rail}>{rail}</nav>}
      </div>
      </AppShellSidebarContext.Provider>
    </AppShellDrawerContext.Provider>
    </AppShellSecondaryContext.Provider>
  );
}

const KEY_STEP = 16;
const SIDE_PANEL_MS = 240;

type DockedSidePanel = AppShellSidePanelValue & { motion: "enter" | "exit" | null };

/**
 * Keeps a closing panel on screen until it has slid away, and marks a panel opened after the
 * page loaded so it slides in; a panel already open when the page mounts just appears.
 */
function useDockedSidePanel(side: AppShellSidePanelValue | null): DockedSidePanel | null {
  const [kept, setKept] = useState(side);
  const [entering, setEntering] = useState(false);
  if (side && side !== kept) {
    if (!kept) setEntering(true);
    setKept(side);
  }
  const exiting = !side && kept !== null;

  useEffect(() => {
    if (!exiting) return;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      setKept(null);
      setEntering(false);
    }, reduce ? 0 : SIDE_PANEL_MS);
    return () => window.clearTimeout(timer);
  }, [exiting]);

  useEffect(() => {
    if (!entering) return;
    const timer = window.setTimeout(() => setEntering(false), SIDE_PANEL_MS);
    return () => window.clearTimeout(timer);
  }, [entering]);

  const shown = side ?? kept;
  return shown ? { ...shown, motion: exiting ? "exit" : entering ? "enter" : null } : null;
}

/**
 * The docked column, joined to the main card: one frame, split by a 1px rule where the resize
 * handle sits. Its content keeps its full width and the column's edge uncovers it as it opens.
 */
function SidePanel({ side, flush }: { side: DockedSidePanel; flush: boolean }) {
  const { label, content, width, minWidth = 320, maxWidth = 640, onResize, motion } = side;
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
    // A flush panel ends at the tool rail rather than at the normal page gutter.
    const rightEdge = flush && width !== undefined ? event.clientX + width : document.documentElement.clientWidth - 12;
    const onMove = (move: PointerEvent) => {
      onResize(clamp(rightEdge - move.clientX));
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
    <aside className={styles.side} aria-label={label} style={style} data-motion={motion ?? undefined}
      inert={motion === "exit"} aria-hidden={motion === "exit" || undefined}>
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
      <div className={styles.sideFrame}>{content}</div>
    </aside>
  );
}
