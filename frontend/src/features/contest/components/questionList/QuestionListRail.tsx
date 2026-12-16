import { Add, Close, Draggable } from "@popcornt/ui";
import { useEffect, useRef, useState, type ComponentType, type ReactNode, type Ref } from "react";
import { WarningAlt } from "@carbon/icons-react";
import { Reorder, useDragControls } from "motion/react";
import { useTranslation } from "react-i18next";
import { AppShellSecondary, StatusIndicator, useAppShellDrawer, useAppShellSecondaryDocked, type StatusTone } from "@/shared/ui/kit";
import styles from "./QuestionListRail.module.scss";

/** One line of an exam's question list. A group holds the rows whose `parentKey` is its key. */
export interface QuestionListRow {
  key: string;
  label: string;
  title: string;
  icon?: ComponentType<{ size?: number }>;
  iconLabel?: string;
  hasIssue?: boolean;
  /** A secondary state, such as a translation to review, shown as a labelled icon. */
  status?: { tone: StatusTone; label: string };
  /** Points the question is worth; a group's row shows its questions' sum. */
  score?: number;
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

/** A square tool beside the add action, such as translating the paper. */
export function QuestionListToolButton({ label, icon: Icon, disabled, onClick }: {
  label: string;
  icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  disabled?: boolean;
  onClick(): void;
}) {
  return (
    <button type="button" className={styles.tool} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Icon size={16} aria-hidden />
    </button>
  );
}

/** The list's add action: a full-width row above the first question, so adding is easy to spot. */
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
  const Icon = open && !popup ? Close : Add;
  return (
    <button
      type="button"
      className={styles.add}
      ref={buttonRef}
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
      <span aria-hidden="true">{label}</span>
    </button>
  );
}

export interface QuestionListRailProps {
  /** Names the list and its bar. */
  label: string;
  title: string;
  /** The exam's full score. */
  total: number;
  rows: QuestionListRow[];
  activeKey: string | null;
  loading?: boolean;
  emptyText?: string;
  /** Sits in its own row above the first question. */
  addAction?: ReactNode;
  /** Square tools at the end of the add row. */
  tools?: ReactNode;
  filter?: ReactNode;
  footer?: ReactNode;
  onSelect(key: string): void;
  onMove?(move: QuestionListMove): void | Promise<void>;
}

const siblingsOf = (row: QuestionListRow, list: QuestionListRow[]) =>
  list.filter((item) => item.parentKey === row.parentKey);

/** The question list every exam type shares: adding on top, the list, the full score at the foot. */
export function QuestionListRail({
  label,
  title,
  total,
  rows,
  activeKey,
  loading = false,
  emptyText,
  addAction,
  tools,
  filter,
  footer,
  onSelect,
  onMove,
}: QuestionListRailProps) {
  const { t } = useTranslation("contest");
  const drawer = useAppShellDrawer();
  const inDrawer = useAppShellSecondaryDocked() && drawer.narrow;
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
  }, [activeKey, inDrawer, drawer.open]);

  const resetPreview = () => {
    drag.current = null;
    previewRef.current = null;
    setPreview(null);
  };

  const start = (row: QuestionListRow) => {
    if (saving) return;
    drag.current = { row, initialKeys: siblingsOf(row, rows).map((item) => item.key) };
    previewRef.current = rows;
  };

  const showPreview = (next: QuestionListRow[]) => {
    previewRef.current = next;
    setPreview(next);
  };

  // Top rows carry their group's questions along with them.
  const reorderTop = (keys: string[]) => {
    if (!drag.current) return;
    const current = previewRef.current ?? rows;
    showPreview(keys.flatMap((key) => current.filter((row) => row.key === key || row.parentKey === key)));
  };

  const reorderChildren = (parentKey: string, keys: string[]) => {
    if (!drag.current) return;
    const current = previewRef.current ?? rows;
    const byKey = new Map(current.map((row) => [row.key, row]));
    let index = 0;
    showPreview(current.map((row) => (row.parentKey === parentKey ? byKey.get(keys[index++])! : row)));
  };

  const commit = async (move: QuestionListMove) => {
    setSaving(true);
    try {
      await onMove?.(move);
    } catch {
      /* The owner reports the failure and reloads the list. */
    } finally {
      resetPreview();
      setSaving(false);
    }
  };

  const finish = async () => {
    const session = drag.current;
    if (!session) {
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
        busy={saving || !onMove}
        onSelect={() => {
          if (inDrawer) drawer.close();
          onSelect(row.key);
        }}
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
    <aside className={styles.rail} data-level="secondary" aria-label={label}>
      {!inDrawer && <h2 className={styles.title}>{title}</h2>}
      {(addAction || tools) && (
        <div className={styles.addRow}>
          <div className={styles.addMain}>{addAction}</div>
          {tools}
        </div>
      )}
      {filter}
      {list}
      <div className={styles.footer}>
        <p className={styles.total}>{t("examEditor.fullScore", "滿分 {{score}}", { score: total })}</p>
        {footer}
      </div>
    </aside>
  );

  return <AppShellSecondary>{rail}</AppShellSecondary>;
}

function QuestionListEntry({
  row,
  active,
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
      drag={!busy}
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
          onKeyDown={(event) => {
            // The handle moves its row from the keyboard too, one place per arrow key.
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            if (!busy) (event.key === "ArrowUp" ? onMoveUp : onMoveDown)?.();
          }}
        >
          <Draggable size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          data-navigation=""
          aria-current={active ? "page" : undefined}
          onClick={onSelect}
          className={styles.select}
        >
          {Icon && (
            <span className={styles.icon} aria-hidden="true">
              <Icon size={16} />
            </span>
          )}
          <span className={styles.body}>
            <span className={styles.meta} data-line="meta">
              <span className={styles.label}>{row.label}</span>
              {row.iconLabel && <span>{row.iconLabel}</span>}
            </span>
            <span className={styles.rowTitle} data-line="title" title={row.title}>{row.title}</span>
          </span>
          {row.score != null && (
            <span className={styles.score}>{row.score}</span>
          )}
          {row.status && (
            <StatusIndicator tone={row.status.tone} iconOnly>{row.status.label}</StatusIndicator>
          )}
          {row.hasIssue && (
            <WarningAlt size={15} className={styles.warning} aria-label={t("workbench.edit.hasIssue", "有發布前問題")} />
          )}
        </button>
      </div>
      {children}
    </Reorder.Item>
  );
}
