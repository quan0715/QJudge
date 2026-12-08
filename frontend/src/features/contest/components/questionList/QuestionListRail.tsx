import { useEffect, useRef, useState, type ComponentType, type ReactNode, type Ref } from "react";
import { Add, ArrowDown, ArrowUp, Close, Draggable, Grid, List, WarningAlt } from "@carbon/icons-react";
import { Reorder, useDragControls } from "motion/react";
import { useTranslation } from "react-i18next";
import { AppShellSecondary, FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import styles from "./QuestionListRail.module.scss";

/** One line of an exam's question list. A group holds the rows whose `parentKey` is its key. */
export interface QuestionListRow {
  key: string;
  label: string;
  title: string;
  icon?: ComponentType<{ size?: number }>;
  iconLabel?: string;
  hasIssue?: boolean;
  group?: boolean;
  parentKey?: string;
}

/** Where a dropped or nudged row lands: beside a sibling, inside the same group if it has one. */
export interface QuestionListMove {
  key: string;
  neighborKey: string;
  position: "before" | "after";
  parentKey?: string;
}

/** The list's add action: a labelled bar button, so adding a question is easy to spot. */
export function QuestionListAddButton({
  label,
  open = false,
  popup,
  disabled,
  navigation = false,
  testId,
  buttonRef,
  onClick,
}: {
  label: string;
  testId?: string;
  /** Opening it changes nothing, so it stays usable while editing is guarded. */
  navigation?: boolean;
  open?: boolean;
  popup?: "menu" | "dialog";
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick(): void;
}) {
  const { t } = useTranslation("contest");
  const Icon = open && !popup ? Close : Add;
  return (
    <ToolbarSegment
      className={styles.add}
      buttonRef={buttonRef}
      disabled={disabled}
      data-navigation={navigation ? "" : undefined}
      data-testid={testId}
      aria-label={label}
      aria-haspopup={popup}
      aria-expanded={open}
      title={label}
      onClick={onClick}
    >
      <Icon size={16} aria-hidden="true" />
      <span aria-hidden="true">{t("examEditor.addShort", "新增")}</span>
    </ToolbarSegment>
  );
}

export interface QuestionListRailProps {
  /** Names the list and its bar. */
  label: string;
  /** Set when the list is the sidebar's second level: it names the view above the list. */
  title?: string;
  header?: ReactNode;
  count: number;
  rows: QuestionListRow[];
  activeKey: string | null;
  locked?: boolean;
  loading?: boolean;
  emptyText?: string;
  /** A square bar button, after the view switch. */
  addAction?: ReactNode;
  footer?: ReactNode;
  onSelect(key: string): void;
  onMove(move: QuestionListMove): void | Promise<void>;
}

const siblingsOf = (row: QuestionListRow, list: QuestionListRow[]) =>
  list.filter((item) => item.parentKey === row.parentKey);

/** The question list every exam type shares: a flush bar, then the list or a grid of numbers. */
export function QuestionListRail({
  label,
  title,
  header,
  count,
  rows,
  activeKey,
  locked = false,
  loading = false,
  emptyText,
  addAction,
  footer,
  onSelect,
  onMove,
}: QuestionListRailProps) {
  const { t } = useTranslation("contest");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [preview, setPreview] = useState<QuestionListRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef<QuestionListRow[] | null>(null);
  const drag = useRef<{ row: QuestionListRow; initialKeys: string[] } | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const displayRows = preview ?? rows;
  const topRows = displayRows.filter((row) => !row.parentKey);

  useEffect(() => {
    if (!activeKey || drag.current) return;
    const element = listRef.current?.querySelector(`[data-row-key="${CSS.escape(activeKey)}"]`);
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "nearest" });
    }
  }, [activeKey, viewMode]);

  const resetPreview = () => {
    drag.current = null;
    previewRef.current = null;
    setPreview(null);
  };

  const start = (row: QuestionListRow) => {
    if (locked || saving) return;
    drag.current = { row, initialKeys: siblingsOf(row, rows).map((item) => item.key) };
    previewRef.current = rows;
  };

  const showPreview = (next: QuestionListRow[]) => {
    previewRef.current = next;
    setPreview(next);
  };

  // Top rows carry their group's questions along with them.
  const reorderTop = (keys: string[]) => {
    if (!drag.current || locked) return;
    const current = previewRef.current ?? rows;
    showPreview(keys.flatMap((key) => current.filter((row) => row.key === key || row.parentKey === key)));
  };

  const reorderChildren = (parentKey: string, keys: string[]) => {
    if (!drag.current || locked) return;
    const current = previewRef.current ?? rows;
    const byKey = new Map(current.map((row) => [row.key, row]));
    let index = 0;
    showPreview(current.map((row) => (row.parentKey === parentKey ? byKey.get(keys[index++])! : row)));
  };

  const commit = async (move: QuestionListMove) => {
    setSaving(true);
    try {
      await onMove(move);
    } catch {
      /* The owner reports the failure and reloads the list. */
    } finally {
      resetPreview();
      setSaving(false);
    }
  };

  const finish = async () => {
    const session = drag.current;
    if (!session || locked) {
      resetPreview();
      return;
    }
    drag.current = null;
    const next = siblingsOf(session.row, previewRef.current ?? rows);
    if (next.every((row, index) => row.key === session.initialKeys[index])) {
      resetPreview();
      return;
    }
    const index = next.findIndex((row) => row.key === session.row.key);
    const neighbor = index === 0 ? next[1] : next[index - 1];
    await commit({
      key: session.row.key,
      neighborKey: neighbor.key,
      position: index === 0 ? "before" : "after",
      parentKey: session.row.parentKey,
    });
  };

  const adjacent = (row: QuestionListRow, direction: -1 | 1): QuestionListMove | null => {
    const list = siblingsOf(row, rows);
    const other = list[list.findIndex((item) => item.key === row.key) + direction];
    if (!other) return null;
    return { key: row.key, neighborKey: other.key, position: direction < 0 ? "before" : "after", parentKey: row.parentKey };
  };

  const entry = (row: QuestionListRow) => {
    const children = row.group ? displayRows.filter((child) => child.parentKey === row.key) : [];
    const up = adjacent(row, -1);
    const down = adjacent(row, 1);
    return (
      <QuestionListEntry
        key={row.key}
        row={row}
        active={activeKey === row.key}
        locked={locked}
        busy={saving}
        onSelect={() => onSelect(row.key)}
        onMoveUp={up ? () => void commit(up) : undefined}
        onMoveDown={down ? () => void commit(down) : undefined}
        onDragStart={() => start(row)}
        onDragEnd={() => void finish()}
        onDragCancel={() => {
          if (drag.current) resetPreview();
        }}
      >
        {children.length > 0 && (
          <Reorder.Group
            as="div"
            axis="y"
            role="group"
            aria-label={row.label}
            values={children.map((child) => child.key)}
            onReorder={(keys) => reorderChildren(row.key, keys)}
          >
            {children.map((child) => entry(child))}
          </Reorder.Group>
        )}
      </QuestionListEntry>
    );
  };

  const list = loading ? (
    <div className={styles.empty} role="status">{t("common.saving", "載入中...")}</div>
  ) : rows.length === 0 ? (
    <div className={styles.empty}>{emptyText ?? t("examEditor.noQuestions", "尚無題目")}</div>
  ) : viewMode === "grid" ? (
    <nav ref={listRef} className={styles.grid} aria-label={label}>
      <div className={styles.gridTiles}>
        {topRows.map((row) => {
          const active = activeKey === row.key;
          return (
            <button
              key={row.key}
              type="button"
              data-navigation=""
              data-row-key={row.key}
              aria-current={active ? "page" : undefined}
              aria-label={[row.label, row.iconLabel, row.title, row.hasIssue ? t("workbench.edit.hasIssue", "有發布前問題") : ""]
                .filter(Boolean)
                .join(" · ")}
              title={row.title || row.label}
              className={styles.gridTile}
              onClick={() => onSelect(row.key)}
            >
              <span>{row.label.replace(/\.$/, "")}</span>
              {row.hasIssue && <span className={styles.gridTileDot} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </nav>
  ) : (
    <Reorder.Group
      ref={listRef}
      as="nav"
      axis="y"
      layoutScroll
      className={styles.list}
      aria-label={label}
      values={topRows.map((row) => row.key)}
      onReorder={reorderTop}
    >
      {topRows.map((row) => entry(row))}
    </Reorder.Group>
  );

  const rail = (
    <aside className={styles.rail} data-level={title ? "secondary" : undefined} aria-label={label}>
      {title && <h2 className={styles.title}>{title}</h2>}
      {header && <div className={styles.header}>{header}</div>}
      <FlushToolbar label={t("workbench.edit.railTools", "題目工具")}>
        <p className={styles.count}>{t("examEditor.questionCount", "{{count}} 題", { count })}</p>
        <ToolbarSpacer />
        {rows.length > 0 && (
          <>
            <ToolbarSegment
              square
              data-navigation=""
              aria-label={t("workbench.edit.railViewList", "清單")}
              title={t("workbench.edit.railViewList", "清單")}
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
            >
              <List size={16} aria-hidden="true" />
            </ToolbarSegment>
            <ToolbarSegment
              square
              data-navigation=""
              aria-label={t("workbench.edit.railViewGrid", "格陣")}
              title={t("workbench.edit.railViewGrid", "格陣")}
              aria-pressed={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
            >
              <Grid size={16} aria-hidden="true" />
            </ToolbarSegment>
          </>
        )}
        {!locked && addAction && (
          <>
            <ToolbarDivider />
            {addAction}
          </>
        )}
      </FlushToolbar>
      {list}
      {footer && <div className={styles.footer}>{footer}</div>}
    </aside>
  );

  return title ? <AppShellSecondary>{rail}</AppShellSecondary> : rail;
}

function QuestionListEntry({
  row,
  active,
  locked,
  busy,
  children,
  onSelect,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  row: QuestionListRow;
  active: boolean;
  locked: boolean;
  busy: boolean;
  children?: ReactNode;
  onSelect(): void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDragStart(): void;
  onDragEnd(): void;
  onDragCancel(): void;
}) {
  const { t } = useTranslation("contest");
  const dragControls = useDragControls();
  const wasDragged = useRef(false);
  const Icon = row.icon;
  const dragLabel = t("workbench.edit.dragHandle", "拖曳排序 {{label}}", { label: row.label });

  return (
    <Reorder.Item
      as="div"
      value={row.key}
      dragListener={false}
      dragControls={dragControls}
      drag={!locked && !busy}
      onDragStart={() => {
        wasDragged.current = true;
        onDragStart();
      }}
      onDragEnd={(event) => {
        // Let Motion release its layout lock before rolling back a cancelled drag.
        if (event.type === "pointercancel") onDragCancel();
        else onDragEnd();
      }}
      className={styles.item}
    >
      <div
        data-row-key={row.key}
        className={styles.row}
        data-child={row.parentKey ? "" : undefined}
        data-active={active || undefined}
        onPointerDown={() => {
          wasDragged.current = false;
        }}
        onClickCapture={(event) => {
          if (wasDragged.current && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {!locked && (
          <button
            type="button"
            disabled={busy}
            aria-label={dragLabel}
            title={dragLabel}
            className={`${styles.iconBtn} ${styles.dragHandle}`}
            onPointerDown={(event) => {
              wasDragged.current = false;
              if (busy) return;
              event.stopPropagation();
              dragControls.start(event);
            }}
          >
            <Draggable size={15} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          data-navigation=""
          aria-current={active ? "page" : undefined}
          onClick={onSelect}
          className={styles.select}
        >
          <span className={styles.label}>{row.label}</span>
          {Icon && (
            <span className={styles.icon} role="img" aria-label={row.iconLabel} title={row.iconLabel}>
              <Icon size={15} />
            </span>
          )}
          <span className={styles.rowTitle} title={row.title}>{row.title}</span>
          {row.hasIssue && (
            <WarningAlt size={15} className={styles.warning} aria-label={t("workbench.edit.hasIssue", "有發布前問題")} />
          )}
        </button>

        {!locked && active && (
          <div className={styles.moveControls}>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label={t("workbench.edit.moveUp", "上移")}
              title={t("workbench.edit.moveUp", "上移")}
              disabled={busy || !onMoveUp}
              onClick={onMoveUp}
            >
              <ArrowUp size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label={t("workbench.edit.moveDown", "下移")}
              title={t("workbench.edit.moveDown", "下移")}
              disabled={busy || !onMoveDown}
              onClick={onMoveDown}
            >
              <ArrowDown size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {children}
    </Reorder.Item>
  );
}
