import React, { useState } from "react";
import { Add, Close, Draggable, Grid, List } from "@carbon/icons-react";
import { Reorder, useDragControls } from "motion/react";
import { useTranslation } from "react-i18next";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { labelForContestProblemOrder } from "@/features/contest/domain/contestProblemOrderLabel";
import { attachReorderPointerSession } from "@/shared/ui/cardListEditor";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./CodingCompose.module.scss";

const PLACEHOLDER_PROBLEM_TITLE = /^test\s*-\s*q\d+$/i;

const getProblemDisplayTitle = (problem: ContestProblemSummary): string => {
  const rawTitle = (problem.title || "").trim();
  if (rawTitle.length > 0 && !PLACEHOLDER_PROBLEM_TITLE.test(rawTitle)) {
    return rawTitle;
  }
  return problem.label ? `Problem ${problem.label}` : "Untitled Problem";
};

export interface CodingProblemListPanelProps {
  header?: React.ReactNode;
  problems: ContestProblemSummary[];
  selectedId: string | null;
  locked?: boolean;
  loading?: boolean;
  saveStatus?: ToolbarSaveStatus;
  sourcePanelOpen?: boolean;
  onToggleSourcePanel?: () => void;
  onSelect: (id: string) => void;
  onReorder: (reordered: ContestProblemSummary[]) => void;
  onReorderPointerSessionChange?: (delta: 1 | -1) => void;
}

const ProblemTreeItem: React.FC<{
  problem: ContestProblemSummary;
  index: number;
  isActive: boolean;
  locked?: boolean;
  onSelect: () => void;
  onReorderPointerSessionChange?: (delta: 1 | -1) => void;
}> = ({
  problem,
  index,
  isActive,
  locked,
  onSelect,
  onReorderPointerSessionChange,
}) => {
  const { t } = useTranslation("contest");
  const dragControls = useDragControls();
  const titleText = getProblemDisplayTitle(problem);
  const label = problem.label || labelForContestProblemOrder(index);

  return (
    <Reorder.Item
      value={problem}
      dragListener={false}
      dragControls={dragControls}
      drag={!locked}
      as="div"
      data-problem-id={problem.id}
      className={styles.reorderItem}
    >
      <div className={[styles.railRow, isActive ? styles.activeRow : ""].filter(Boolean).join(" ")}>
        {!locked && (
          <button
            type="button"
            className={`${styles.railIconBtn} ${styles.dragHandle}`}
            data-drag-handle=""
            data-testid={`coding-sidebar-drag-${problem.id}`}
            aria-label={t("workbench.edit.dragHandle", "拖曳排序 {{label}}", { label })}
            title={t("workbench.edit.dragHandle", "拖曳排序 {{label}}", { label })}
            onPointerDown={(e) => {
              e.stopPropagation();
              attachReorderPointerSession(
                onReorderPointerSessionChange,
                (ev) => dragControls.start(ev),
                e,
              );
            }}
          >
            <Draggable size={15} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          data-navigation=""
          aria-current={isActive ? "page" : undefined}
          className={styles.rowSelect}
          onClick={onSelect}
        >
          <span className={styles.rowLabel}>{label}.</span>
          <span className={styles.rowTitle} title={titleText}>
            {titleText}
          </span>
          {problem.maxScore != null && (
            <span className={styles.rowScore}>{formatScoreCompact(problem.maxScore)}</span>
          )}
        </button>
      </div>
    </Reorder.Item>
  );
};

const CodingProblemListPanel: React.FC<CodingProblemListPanelProps> = ({
  header,
  problems,
  selectedId,
  locked = false,
  loading = false,
  saveStatus = "idle",
  sourcePanelOpen = false,
  onToggleSourcePanel,
  onSelect,
  onReorder,
  onReorderPointerSessionChange,
}) => {
  const { t } = useTranslation("contest");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const listRef = React.useRef<HTMLDivElement>(null);
  const reorderDragDepthRef = React.useRef(0);

  const bumpReorderSession = React.useCallback(
    (delta: 1 | -1) => {
      reorderDragDepthRef.current = Math.max(0, reorderDragDepthRef.current + delta);
      onReorderPointerSessionChange?.(delta);
    },
    [onReorderPointerSessionChange],
  );

  const totalScore = problems.reduce(
    (sum, problem) => sum + (problem.maxScore ?? 0),
    0,
  );

  React.useEffect(() => {
    if (!selectedId || !listRef.current) return;
    if (reorderDragDepthRef.current > 0) return;
    const el = listRef.current.querySelector(`[data-problem-id="${selectedId}"]`);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedId, viewMode]);

  const statusText =
    saveStatus === "saving"
      ? t("examWorkspace.publish.saving", "儲存中…")
      : saveStatus === "saved"
        ? t("examWorkspace.publish.saved", "已儲存")
        : saveStatus === "error"
          ? t("answering.status.error", "儲存失敗")
          : null;

  return (
    <aside
      className={styles.rail}
      aria-label={t("examEditor.questionList", "題目列表")}
    >
      <div className={styles.railHeader}>
        {header}
        <div className={styles.railMetaRow}>
          <p className={styles.summary}>
            {t("workbench.edit.summary", "總分 {{totalScore}}", {
              totalScore: formatScoreCompact(totalScore),
            })}
          </p>
          {problems.length > 0 && (
            <div
              className={styles.viewSwitcher}
              role="group"
              aria-label={t("workbench.edit.railViewAria", "切換題目導覽檢視")}
            >
              <button
                type="button"
                data-navigation=""
                className={styles.viewSwitchButton}
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
              >
                <List size={13} aria-hidden="true" />
                <span>{t("workbench.edit.railViewList", "清單")}</span>
              </button>
              <button
                type="button"
                data-navigation=""
                className={styles.viewSwitchButton}
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
              >
                <Grid size={13} aria-hidden="true" />
                <span>{t("workbench.edit.railViewGrid", "格陣")}</span>
              </button>
            </div>
          )}
        </div>

        {!locked && onToggleSourcePanel && (
          <button
            type="button"
            data-navigation=""
            data-testid="contest-editor-open-source"
            aria-expanded={sourcePanelOpen}
            className={styles.sourceTrigger}
            onClick={onToggleSourcePanel}
          >
            {sourcePanelOpen ? (
              <>
                <Close size={14} aria-hidden="true" />
                <span>{t("examEditor.collapseSourcePanel", "收起題目來源")}</span>
              </>
            ) : (
              <>
                <Add size={14} aria-hidden="true" />
                <span>{t("workbench.edit.addQuestion", "新增題目")}</span>
              </>
            )}
          </button>
        )}
      </div>

      {loading ? (
        <div className={styles.railEmpty} role="status">
          {t("common.saving", "載入中...")}
        </div>
      ) : problems.length === 0 ? (
        <div className={styles.railEmpty}>
          {t("examEditor.noQuestions", "尚無題目")}
        </div>
      ) : viewMode === "grid" ? (
        <nav
          ref={listRef}
          className={styles.railGrid}
          aria-label={t("examEditor.questionList", "題目列表")}
        >
          <div className={styles.railGridTiles}>
            {problems.map((problem, index) => {
              const label = problem.label || labelForContestProblemOrder(index);
              const titleText = getProblemDisplayTitle(problem);
              const active = selectedId === problem.id;
              return (
                <button
                  key={problem.id}
                  type="button"
                  data-navigation=""
                  data-problem-id={problem.id}
                  aria-current={active ? "page" : undefined}
                  aria-label={`${label}. ${titleText}`}
                  title={titleText}
                  className={styles.gridTile}
                  onClick={() => onSelect(problem.id)}
                >
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : (
        <Reorder.Group
          ref={listRef}
          axis="y"
          values={problems}
          onReorder={onReorder}
          as="nav"
          aria-label={t("examEditor.questionList", "題目列表")}
          className={styles.railList}
        >
          {problems.map((problem, index) => (
            <ProblemTreeItem
              key={problem.id}
              problem={problem}
              index={index}
              isActive={selectedId === problem.id}
              locked={locked}
              onSelect={() => onSelect(problem.id)}
              onReorderPointerSessionChange={bumpReorderSession}
            />
          ))}
        </Reorder.Group>
      )}

      <div className={styles.railFooter}>
        <span>{t("examEditor.questionCount", "{{count}} 題", { count: problems.length })}</span>
        {statusText && (
          <span className={styles.saveStatus} data-state={saveStatus} role="status">
            {statusText}
          </span>
        )}
      </div>
    </aside>
  );
};

export default CodingProblemListPanel;
