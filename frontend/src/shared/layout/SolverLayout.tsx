import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from "react";
import { Button, IconButton } from "@carbon/react";
import {
  DocumentBlank,
  Close,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import "./SolverLayout.scss";
import { PanelHeader } from "./PanelHeader";

interface SolverLayoutProps {
  menuPanel?: React.ReactNode;
  statementContent: React.ReactNode;
  editorPanel: React.ReactNode;
  resultPanel?: React.ReactNode;
  statementTitle: string;
  statementKey?: string;
  statementFooter?: React.ReactNode;
  /** Controlled statement collapsed state */
  statementCollapsed?: boolean;
  allowStatementCollapse?: boolean;
  /** Callback when statement collapsed state changes */
  onStatementCollapsedChange?: (collapsed: boolean) => void;
  resultCollapsed?: boolean;
}

// Collapsed size in pixels
const COLLAPSED_SIZE_PX = 48;
const MIN_STATEMENT_WIDTH = 200;
const MIN_EDITOR_HEIGHT = 100;
const MIN_RESULT_HEIGHT = 100;

// LocalStorage key for statement width
const STATEMENT_WIDTH_STORAGE_KEY = "solver-layout:statement-width";
const DEFAULT_STATEMENT_WIDTH_PERCENT = 35; // 50% of available width

/**
 * SolverLayout - IDE-style layout for problem solving
 *
 * Layout structure:
 * ┌────┬──────────────┬─────────────────────────┐
 * │    │              │      Editor (Top)       │
 * │Menu│  Statement   ├─────────────────────────┤
 * │48px│   (Left)     │    Result (Bottom)      │
 * │    │  可收合48px  │    可收合48px           │
 * └────┴──────────────┴─────────────────────────┘
 */
export const SolverLayout: React.FC<SolverLayoutProps> = ({
  menuPanel,
  statementContent,
  editorPanel,
  resultPanel,
  statementTitle,
  statementKey,
  allowStatementCollapse = true,
  statementFooter,
  statementCollapsed: statementCollapsedProp,
  onStatementCollapsedChange,
  resultCollapsed: resultCollapsedProp,
}) => {
  const { t } = useTranslation("common");
  const hasResultPanel = resultPanel != null;
  // Internal state for uncontrolled mode
  const [statementCollapsedInternal, setStatementCollapsedInternal] = useState(false);
  // Use controlled state if provided, otherwise use internal state
  const isControlled = statementCollapsedProp !== undefined;
  const statementCollapsed = allowStatementCollapse && (isControlled ? statementCollapsedProp : statementCollapsedInternal);

  // Update collapsed state (works for both controlled and uncontrolled)
  const setStatementCollapsed = (collapsed: boolean) => {
    if (isControlled) {
      onStatementCollapsedChange?.(collapsed);
    } else {
      setStatementCollapsedInternal(collapsed);
    }
  };

  // Use prop for result collapsed state
  const resultCollapsed = resultCollapsedProp ?? false;

  // Resize state - initialize from localStorage using lazy initializer
  const [statementWidth, setStatementWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 500; // SSR fallback
    const savedWidth = localStorage.getItem(STATEMENT_WIDTH_STORAGE_KEY);
    if (savedWidth) {
      const parsed = parseInt(savedWidth, 10);
      if (!isNaN(parsed) && parsed >= MIN_STATEMENT_WIDTH) {
        return parsed;
      }
    }
    // Default: estimate 50% of typical viewport (will be recalculated on mount)
    return Math.max(MIN_STATEMENT_WIDTH, window.innerWidth * 0.35);
  });
  const statementWidthRef = useRef(statementWidth);
  const [editorHeightPercent, setEditorHeightPercent] = useState(64); // % — the editor keeps most of the height when results open
  const layoutRef = useRef<HTMLDivElement>(null);
  const rightColumnRef = useRef<HTMLDivElement>(null);
  const statementBodyRef = useRef<HTMLDivElement>(null);
  const statementScrollPositions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (statementKey && statementBodyRef.current) {
      statementBodyRef.current.scrollTop = statementScrollPositions.current.get(statementKey) ?? 0;
    }
  }, [statementKey, statementCollapsed]);
  const hasInitializedWidth = useRef(false);

  // Dragging state
  const isDraggingHorizontal = useRef(false);
  const isDraggingVertical = useRef(false);

  // Recalculate 50% width on first render if no saved width
  useEffect(() => {
    if (hasInitializedWidth.current) return;
    hasInitializedWidth.current = true;

    const savedWidth = localStorage.getItem(STATEMENT_WIDTH_STORAGE_KEY);
    if (savedWidth) return; // Already loaded from localStorage

    // Calculate 50% of available width on mount
    if (layoutRef.current) {
      const layoutWidth = layoutRef.current.getBoundingClientRect().width;
      const menuWidth = menuPanel ? 48 : 0;
      const availableWidth = layoutWidth - menuWidth;
      const defaultWidth = Math.max(
        MIN_STATEMENT_WIDTH,
        availableWidth * (DEFAULT_STATEMENT_WIDTH_PERCENT / 100)
      );
      setStatementWidth(defaultWidth);
    }
  }, [menuPanel]);

  useEffect(() => {
    statementWidthRef.current = statementWidth;
  }, [statementWidth]);

  // Save statement width to localStorage when it changes (debounced via resize handler)
  const saveStatementWidth = useCallback((width: number) => {
    if (width >= MIN_STATEMENT_WIDTH) {
      localStorage.setItem(
        STATEMENT_WIDTH_STORAGE_KEY,
        String(Math.round(width))
      );
    }
  }, []);

  // Horizontal resize (statement width)
  const handleHorizontalMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingHorizontal.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  // Vertical resize (editor/result height)
  const handleVerticalMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingVertical.current = true;
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingHorizontal.current && layoutRef.current) {
        const layoutRect = layoutRef.current.getBoundingClientRect();
        const menuWidth = menuPanel ? 48 : 0;
        const newWidth = e.clientX - layoutRect.left - menuWidth;
        const maxWidth = layoutRect.width - menuWidth - 300; // Leave 300px for right column
        setStatementWidth(
          Math.max(MIN_STATEMENT_WIDTH, Math.min(newWidth, maxWidth))
        );
      }

      if (isDraggingVertical.current && rightColumnRef.current) {
        const columnRect = rightColumnRef.current.getBoundingClientRect();
        const relativeY = e.clientY - columnRect.top;
        const totalHeight = columnRect.height;
        const percent = (relativeY / totalHeight) * 100;
        const minEditorPercent = (MIN_EDITOR_HEIGHT / totalHeight) * 100;
        const maxEditorPercent = 100 - (MIN_RESULT_HEIGHT / totalHeight) * 100;
        setEditorHeightPercent(
          Math.max(minEditorPercent, Math.min(percent, maxEditorPercent))
        );
      }
    };

    const handleMouseUp = () => {
      // Save to localStorage when done dragging horizontal
      if (isDraggingHorizontal.current) {
        saveStatementWidth(statementWidthRef.current);
      }
      isDraggingHorizontal.current = false;
      isDraggingVertical.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [menuPanel, saveStatementWidth]);

  return (
    <div className="solver-layout" data-paper-workspace={!hasResultPanel || undefined} ref={layoutRef}>
      {/* Optional Menu Panel - Fixed 48px */}
      {menuPanel && <div className="solver-layout__menu">{menuPanel}</div>}

      {/* Statement Panel */}
      <div
        className={`solver-layout__statement ${
          statementCollapsed ? "solver-layout__statement--collapsed" : ""
        }`}
        style={{
          width: statementCollapsed
            ? `${COLLAPSED_SIZE_PX}px`
            : `${statementWidth}px`,
        }}
      >
        {statementCollapsed ? (
          <div className="solver-layout__collapsed-bar">
            <Button
              kind="ghost"
              hasIconOnly
              renderIcon={DocumentBlank}
              iconDescription={statementTitle}
              onClick={() => setStatementCollapsed(false)}
            />
          </div>
        ) : (
          <div className="solver-layout__statement-content">
            <PanelHeader title={statementTitle} actions={allowStatementCollapse && <IconButton
                kind="ghost"
                size="sm"
                align="bottom-right"
                label={t("workspaceTopNav.closeInfoPanel")}
                onClick={() => setStatementCollapsed(true)}
              ><Close size={20} /></IconButton>} />
            <div className="solver-layout__statement-body" ref={statementBodyRef} onScroll={(event) => {
              if (statementKey) statementScrollPositions.current.set(statementKey, event.currentTarget.scrollTop);
            }}>
              {statementContent}
            </div>
            {statementFooter}
          </div>
        )}
      </div>

      {/* Horizontal Resize Handle */}
      {!statementCollapsed && (
        <div
          className="solver-layout__resize-handle solver-layout__resize-handle--horizontal"
          role="separator"
          tabIndex={0}
          aria-label={t("workspaceTopNav.resizeStatement", "調整題目區寬度")}
          aria-orientation="vertical"
          aria-valuemin={MIN_STATEMENT_WIDTH}
          aria-valuenow={Math.round(statementWidth)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const max = (layoutRef.current?.clientWidth ?? 800) - (menuPanel ? 48 : 0) - 300;
            const width = Math.max(MIN_STATEMENT_WIDTH, Math.min(statementWidth + (event.key === "ArrowRight" ? 16 : -16), max));
            setStatementWidth(width);
            saveStatementWidth(width);
          }}
          onMouseDown={handleHorizontalMouseDown}
        />
      )}

      {/* Right Column: Editor + Result */}
      <div className="solver-layout__right" ref={rightColumnRef}>
        {/* Editor Panel */}
        <div
          className="solver-layout__editor"
          style={{
            height: !hasResultPanel ? "100%" : resultCollapsed
              ? `calc(100% - ${COLLAPSED_SIZE_PX}px - var(--solver-collapsed-gap, 0px))`
              : `calc(${editorHeightPercent}% - var(--solver-gutter, 1px) / 2)`, // Share the resize gutter between both panes
            flex: "none",
          }}
        >
          {editorPanel}
        </div>

        {/* Vertical Resize Handle */}
        {hasResultPanel && !resultCollapsed && (
          <div
            className="solver-layout__resize-handle solver-layout__resize-handle--vertical"
            onMouseDown={handleVerticalMouseDown}
          />
        )}

        {/* Result Panel */}
        {hasResultPanel && <div
          className={`solver-layout__result ${
            resultCollapsed ? "solver-layout__result--collapsed" : ""
          }`}
          style={{
            height: resultCollapsed
              ? `${COLLAPSED_SIZE_PX}px`
              : `calc(${100 - editorHeightPercent}% - var(--solver-gutter, 1px) / 2)`,
            flex: "none",
          }}
        >
          {resultPanel}
        </div>}
      </div>
    </div>
  );
};

export default SolverLayout;
