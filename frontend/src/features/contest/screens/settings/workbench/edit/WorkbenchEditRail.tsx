import { useRef, useState, type ReactNode } from "react";
import { Grid, List, WarningAlt } from "@carbon/icons-react";
import { Reorder } from "motion/react";
import { useTranslation } from "react-i18next";
import type { PaperMoveTarget } from "@/features/contest/domain/paperMoveModel";
import { Button, FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import type { EditRailRow } from "./editRailModel";
import { WorkbenchEditRailEntry } from "./WorkbenchEditRailEntry";
import { WorkbenchQuestionTypeMenu, type AddMenuChoice } from "./WorkbenchQuestionTypeMenu";
import styles from "./WorkbenchEdit.module.scss";

export interface WorkbenchEditRailProps {
  header: ReactNode;
  rows: EditRailRow[];
  activeKey: string | null;
  locked: boolean;
  issueCount: number;
  questionCount: number;
  onSelect(key: string): void;
  onMove(itemId: string, target: PaperMoveTarget): void | Promise<void>;
  onAdd(choice: AddMenuChoice): void;
  onOpenPublishCheck(): void;
}

export function WorkbenchEditRail({
  header,
  rows,
  activeKey,
  locked,
  issueCount,
  questionCount,
  onSelect,
  onMove,
  onAdd,
  onOpenPublishCheck,
}: WorkbenchEditRailProps) {
  const { t } = useTranslation("contest");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [preview, setPreview] = useState<EditRailRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef<EditRailRow[] | null>(null);
  const drag = useRef<{ row: EditRailRow; initialKeys: string[] } | null>(null);
  const displayRows = preview ?? rows;

  const siblings = (row: EditRailRow, list: EditRailRow[]) =>
    list.filter((item) =>
      row.kind === "child"
        ? item.kind === "child" && item.blockId === row.blockId
        : item.kind !== "child",
    );

  const resetPreview = () => {
    drag.current = null;
    previewRef.current = null;
    setPreview(null);
  };

  const start = (row: EditRailRow) => {
    if (locked || saving) return;
    drag.current = {
      row,
      initialKeys: siblings(row, rows).map((item) => item.key),
    };
    previewRef.current = rows;
  };

  const showPreview = (next: EditRailRow[]) => {
    previewRef.current = next;
    setPreview(next);
  };

  const reorderTop = (keys: string[]) => {
    if (!drag.current || locked) return;
    const current = previewRef.current ?? rows;
    showPreview(
      keys.flatMap((key) => current.filter((row) => row.blockId === key)),
    );
  };

  const reorderChildren = (groupId: string, keys: string[]) => {
    if (!drag.current || locked) return;
    const current = previewRef.current ?? rows;
    const byKey = new Map(current.map((row) => [row.key, row]));
    let index = 0;
    showPreview(
      current.map((row) =>
        row.kind === "child" && row.blockId === groupId
          ? byKey.get(keys[index++])!
          : row,
      ),
    );
  };

  const finish = async () => {
    const session = drag.current;
    if (!session || locked) {
      resetPreview();
      return;
    }
    drag.current = null;
    const next = siblings(session.row, previewRef.current ?? rows);
    if (next.every((row, index) => row.key === session.initialKeys[index])) {
      resetPreview();
      return;
    }
    const index = next.findIndex((row) => row.key === session.row.key);
    const neighbor = index === 0 ? next[1] : next[index - 1];
    const position = index === 0 ? "before" : "after";
    const target: PaperMoveTarget =
      session.row.kind === "child"
        ? {
            zone: "group",
            groupId: session.row.blockId,
            refQuestionId: neighbor.questionId!,
            position,
          }
        : { zone: "top", refBlockId: neighbor.blockId, position };
    setSaving(true);
    try {
      await onMove(session.row.questionId ?? session.row.blockId, target);
    } catch {
      /* The container reports the save failure and reloads the paper. */
    } finally {
      resetPreview();
      setSaving(false);
    }
  };

  const adjacent = (
    row: EditRailRow,
    direction: -1 | 1,
  ): PaperMoveTarget | null => {
    const list = siblings(row, rows);
    const other =
      list[list.findIndex((item) => item.key === row.key) + direction];
    if (!other) return null;
    return row.kind === "child"
      ? {
          zone: "group",
          groupId: row.blockId,
          refQuestionId: other.questionId!,
          position: direction < 0 ? "before" : "after",
        }
      : {
          zone: "top",
          refBlockId: other.blockId,
          position: direction < 0 ? "before" : "after",
        };
  };

  const entry = (row: EditRailRow, children?: ReactNode) => {
    const up = adjacent(row, -1);
    const down = adjacent(row, 1);
    return (
      <WorkbenchEditRailEntry
        key={row.key}
        row={row}
        active={activeKey === row.key}
        locked={locked}
        busy={saving}
        onSelect={() => onSelect(row.key)}
        onMoveUp={
          up
            ? () => {
                void onMove(row.questionId ?? row.blockId, up);
              }
            : undefined
        }
        onMoveDown={
          down
            ? () => {
                void onMove(row.questionId ?? row.blockId, down);
              }
            : undefined
        }
        onDragStart={() => start(row)}
        onDragEnd={() => {
          void finish();
        }}
        onDragCancel={() => {
          if (drag.current) resetPreview();
        }}
      >
        {children}
      </WorkbenchEditRailEntry>
    );
  };

  const topRows = displayRows.filter((row) => row.kind !== "child");

  return (
    <aside
      className={styles.rail}
      aria-label={t("workbench.edit.questions", "題目")}
    >
      {header && <div className={styles.railHeader}>{header}</div>}
      <FlushToolbar label={t("workbench.edit.railTools", "題目工具")}>
        <p className={styles.railCount}>
          {t("examEditor.questionCount", "{{count}} 題", { count: questionCount })}
        </p>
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
        {!locked && (
          <>
            <ToolbarDivider />
            <WorkbenchQuestionTypeMenu toolbar onAdd={onAdd} />
          </>
        )}
      </FlushToolbar>

      {viewMode === "grid" ? (
        <nav
          className={styles.railGrid}
          aria-label={t("workbench.edit.questions", "題目")}
        >
          <div className={styles.railGridTiles}>
            {topRows.map((row) => {
              const active = activeKey === row.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  data-navigation=""
                  aria-current={active ? "page" : undefined}
                  aria-label={[
                    row.label,
                    row.typeText,
                    row.title,
                    row.hasIssue ? t("workbench.edit.hasIssue", "有發布前問題") : "",
                  ]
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
          as="nav"
          axis="y"
          layoutScroll
          className={styles.railList}
          aria-label={t("workbench.edit.questions", "題目")}
          values={topRows.map((row) => row.key)}
          onReorder={reorderTop}
        >
          {topRows.map((row) => {
            const children = displayRows.filter(
              (child) =>
                child.kind === "child" && child.blockId === row.blockId,
            );
            return entry(
              row,
              row.kind === "group" && children.length > 0 ? (
                <Reorder.Group
                  as="div"
                  axis="y"
                  aria-label={row.label}
                  values={children.map((child) => child.key)}
                  onReorder={(keys) => reorderChildren(row.blockId, keys)}
                >
                  {children.map((child) => entry(child))}
                </Reorder.Group>
              ) : undefined,
            );
          })}
        </Reorder.Group>
      )}

      {issueCount > 0 && (
        <div className={styles.railFooter}>
          <section
            role="region"
            aria-label={t("workbench.edit.publishCheck", "發布前檢查")}
            className={styles.publishNotice}
          >
            <div className={styles.publishNoticeBody}>
              <WarningAlt size={16} className={styles.warning} aria-hidden="true" />
              <span>
                {t("workbench.edit.publishCount", "發布前檢查 {{count}} 項", {
                  count: issueCount,
                })}
              </span>
            </div>
            <Button kind="ghost" size="sm" data-navigation="" onClick={onOpenPublishCheck}>
              {t("workbench.edit.reviewChecks", "查看")}
            </Button>
          </section>
        </div>
      )}
    </aside>
  );
}
