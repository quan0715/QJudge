import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Copy, DocumentAdd, TrashCan } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Button, ToolbarSegment } from "@/shared/ui/kit";
import { QUESTION_EDITOR_TAB_ORDER, type QuestionEditorTab } from "./questionEditorTabs";
import { useEditorTab } from "./useEditorTab";
import styles from "./QuestionWorkbench.module.scss";

export interface QuestionEditorFrameProps {
  label: string;
  /** The question type as text, when the type cannot be changed here (groups, coding). */
  typeLabel?: string;
  typeControl?: ReactNode;
  badges?: ReactNode;
  status?: ReactNode;
  onDuplicate?: () => void;
  onSaveToBank?: () => void;
  saveToBankDisabledReason?: string;
  onDelete?: () => void;
  /** Defaults to 刪除這題. */
  deleteLabel?: string;
  score?: ReactNode;
  /** Only the tabs that have content for this question. */
  tabs: QuestionEditorTab[];
  /** Shown under every tab, e.g. the manual-save panel. */
  footer?: ReactNode;
  backLabel?: string;
  onBack?: () => void;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?: (direction: "prev" | "next") => void;
}

/** One editor layout for every question type: header, tabs, score, navigation. */
export function QuestionEditorFrame({
  label,
  typeLabel,
  typeControl,
  badges,
  status,
  onDuplicate,
  onSaveToBank,
  saveToBankDisabledReason,
  onDelete,
  deleteLabel: deleteLabelProp,
  score,
  tabs,
  footer,
  backLabel,
  onBack,
  prevLabel,
  nextLabel,
  onNavigate,
}: QuestionEditorFrameProps) {
  const { t } = useTranslation("contest");
  const ordered = QUESTION_EDITOR_TAB_ORDER.flatMap((id) => tabs.filter((tab) => tab.id === id));
  const [active, setActive] = useEditorTab(ordered.map((tab) => tab.id));
  const tabLabel = {
    content: t("workbench.edit.tabs.content", "題目"),
    grading: t("workbench.edit.tabs.grading", "評分"),
    settings: t("workbench.edit.tabs.settings", "設定"),
  };
  const saveToBankLabel = t("workbench.edit.saveToBank", "收錄到題庫");
  const duplicateLabel = t("workbench.edit.duplicate", "複製這題");
  const deleteLabel = deleteLabelProp ?? t("workbench.edit.deleteQuestion", "刪除這題");

  return (
    <article className={styles.editor}>
      <header className={styles.editorHeader}>
        {backLabel && onBack && (
          <button type="button" data-navigation="" className={styles.backLink} onClick={onBack}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{t("workbench.edit.backToGroup", "回到 {{label}}", { label: backLabel })}</span>
          </button>
        )}
        <div className={styles.headerIdentity}>
          <h1>
            <span className={styles.questionLabel}>{label}</span>
            {typeLabel && <span className={styles.questionType}>{typeLabel}</span>}
          </h1>
          {typeControl}
          {badges}
        </div>
        {status}
        <div className={styles.questionActions}>
          {onSaveToBank && (
            <ToolbarSegment
              square
              data-navigation=""
              aria-label={saveToBankLabel}
              title={saveToBankDisabledReason ?? saveToBankLabel}
              disabled={Boolean(saveToBankDisabledReason)}
              onClick={onSaveToBank}
            >
              <DocumentAdd size={16} aria-hidden="true" />
            </ToolbarSegment>
          )}
          {onDuplicate && (
            <ToolbarSegment square aria-label={duplicateLabel} title={duplicateLabel} onClick={onDuplicate}>
              <Copy size={16} aria-hidden="true" />
            </ToolbarSegment>
          )}
          {onDelete && (
            <ToolbarSegment square aria-label={deleteLabel} title={deleteLabel} onClick={onDelete}>
              <TrashCan size={16} aria-hidden="true" />
            </ToolbarSegment>
          )}
        </div>
      </header>

      {(ordered.length > 1 || score) && (
        <div className={styles.tabBarRow}>
          {ordered.length > 1 ? (
            <div role="tablist" aria-label={t("examEditor.problemEditTabs", "題目編輯分頁")} className={styles.tabBar}>
              {ordered.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-navigation=""
                  aria-selected={active === tab.id}
                  className={styles.tabButton}
                  onClick={() => setActive(tab.id)}
                >
                  {tabLabel[tab.id]}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          {score}
        </div>
      )}

      <div
        role={ordered.length > 1 ? "tabpanel" : undefined}
        aria-label={ordered.length > 1 ? tabLabel[active] : undefined}
        className={styles.tabPanel}
      >
        {ordered.find((tab) => tab.id === active)?.content}
      </div>

      {footer}

      {onNavigate && (
        <nav className={styles.questionNavigation} aria-label={t("workbench.edit.questionNavigation", "切換題目")}>
          <Button kind="ghost" size="sm" data-navigation="" disabled={!prevLabel} onClick={() => onNavigate("prev")}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>
              {prevLabel
                ? t("workbench.edit.previousLabel", "上一題 {{label}}", { label: prevLabel })
                : t("workbench.edit.previous", "上一題")}
            </span>
          </Button>
          <Button kind="ghost" size="sm" data-navigation="" disabled={!nextLabel} onClick={() => onNavigate("next")}>
            <span>
              {nextLabel
                ? t("workbench.edit.nextLabel", "下一題 {{label}}", { label: nextLabel })
                : t("workbench.edit.next", "下一題")}
            </span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        </nav>
      )}
    </article>
  );
}
