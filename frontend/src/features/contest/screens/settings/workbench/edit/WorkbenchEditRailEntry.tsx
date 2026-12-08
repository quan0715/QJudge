import { useRef, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Draggable,
  GroupObjects,
  WarningAlt,
} from "@carbon/icons-react";
import { Reorder, useDragControls } from "motion/react";
import { useTranslation } from "react-i18next";
import { EXAM_QUESTION_TYPE_ICON } from "@/shared/ui/examQuestionTypeVisual";
import type { EditRailRow } from "./editRailModel";
import styles from "./WorkbenchEdit.module.scss";

interface WorkbenchEditRailEntryProps {
  row: EditRailRow;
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
}

export function WorkbenchEditRailEntry({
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
}: WorkbenchEditRailEntryProps) {
  const { t } = useTranslation("contest");
  const dragControls = useDragControls();
  const wasDragged = useRef(false);
  const TypeIcon = row.questionType
    ? EXAM_QUESTION_TYPE_ICON[row.questionType]
    : GroupObjects;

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
      className={styles.reorderItem}
    >
      <div
        data-row-key={row.key}
        className={[
          styles.railRow,
          row.kind === "child" ? styles.childRow : "",
          active ? styles.activeRow : "",
        ]
          .filter(Boolean)
          .join(" ")}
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
            aria-label={t("workbench.edit.dragHandle", "拖曳排序 {{label}}", {
              label: row.label,
            })}
            title={t("workbench.edit.dragHandle", "拖曳排序 {{label}}", {
              label: row.label,
            })}
            className={`${styles.railIconBtn} ${styles.dragHandle}`}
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
          className={styles.rowSelect}
        >
          <span className={styles.rowLabel}>{row.label}</span>
          <span
            className={styles.rowTypeIcon}
            role="img"
            aria-label={row.typeText}
            title={row.typeText}
          >
            <TypeIcon size={15} />
          </span>
          <span className={styles.rowTitle} title={row.title}>
            {row.title}
          </span>
          {row.hasIssue && (
            <WarningAlt
              size={15}
              className={styles.warning}
              aria-label={t("workbench.edit.hasIssue", "有發布前問題")}
            />
          )}
        </button>

        {!locked && active && (
          <div className={styles.moveControls}>
            <button
              type="button"
              className={styles.railIconBtn}
              aria-label={t("workbench.edit.moveUp", "上移")}
              title={t("workbench.edit.moveUp", "上移")}
              disabled={busy || !onMoveUp}
              onClick={onMoveUp}
            >
              <ArrowUp size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.railIconBtn}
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
