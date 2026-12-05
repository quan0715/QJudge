import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Copy, DataBase, TrashCan } from "@carbon/icons-react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import BasicInfoSection from "@/features/problems/components/edit/problemForm/sections/BasicInfoSection";
import ContentSection from "@/features/problems/components/edit/problemForm/sections/ContentSection";
import LanguageConfigSection from "@/features/problems/components/edit/problemForm/sections/LanguageConfigSection";
import TestCasesSection from "@/features/problems/components/edit/problemForm/sections/TestCasesSection";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { formSchemaToPreview } from "@/features/problems/forms/problemPreviewAdapter";
import { SaveToBankModal } from "@/features/question-banks/components/SaveToBankModal";
import { Button, Tag } from "@/shared/ui/kit";
import { ConfirmModal, useConfirmModal } from "@/shared/ui/modal";
import { ProblemPreview } from "@/shared/ui/problem";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./CodingCompose.module.scss";
import { isContestProblemLinkedToBank } from "./codingContestProblemBank";
import { CODING_PROBLEM_DIFFICULTY_TAG } from "./codingProblemDifficultyDisplay";

type CodingTabId = "preview" | "content" | "testCases" | "basic" | "languages";

interface CodingProblemTabbedEditorProps {
  contestProblemId: string;
  orderLabel: string;
  score?: number;
  difficulty?: string;
  frozen?: boolean;
  contestBinding: Pick<ContestProblemSummary, "sourceBank" | "sourceMode">;
  problemId: string;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?: (direction: "prev" | "next") => void;
  onScoreChange?: (score: number) => Promise<void>;
  onSaveToBankSuccess?: () => void;
  onDelete?: () => Promise<void>;
  onDuplicate?: () => void | Promise<void>;
}

const DIFFICULTY_TONE: Record<string, "success" | "accent" | "danger" | "neutral"> = {
  easy: "success",
  medium: "accent",
  hard: "danger",
};

const CodingProblemTabbedEditor: React.FC<CodingProblemTabbedEditorProps> = ({
  contestProblemId,
  orderLabel,
  score,
  difficulty,
  frozen = false,
  contestBinding,
  problemId,
  prevLabel,
  nextLabel,
  onNavigate,
  onScoreChange,
  onSaveToBankSuccess,
  onDelete,
  onDuplicate,
}) => {
  const { t } = useTranslation("contest");
  const { control } = useFormContext<ProblemFormSchema>();
  const formValues = useWatch({ control });
  const titleLive = formValues?.title;
  const { autoSave } = useProblemEdit();
  const { confirm, modalProps } = useConfirmModal();
  const [activeTab, setActiveTab] = useState<CodingTabId>("preview");
  const [saveToBankOpen, setSaveToBankOpen] = useState(false);
  const [scoreDraft, setScoreDraft] = useState<number | string | null>(null);

  const previewData = useMemo(
    () => formSchemaToPreview(formValues as ProblemFormSchema),
    [formValues],
  );

  const handleDelete = async () => {
    if (!onDelete) return;
    const accepted = await confirm({
      title: t("examEditor.confirmRemoveProblem", "確定要從競賽移除此題？"),
      danger: true,
      confirmLabel: t("button.delete", "刪除"),
      cancelLabel: t("button.cancel", "取消"),
    });
    if (accepted) await onDelete();
  };

  const diffMeta =
    difficulty && CODING_PROBLEM_DIFFICULTY_TAG[difficulty]
      ? CODING_PROBLEM_DIFFICULTY_TAG[difficulty]
      : null;
  const diffTone = difficulty ? (DIFFICULTY_TONE[difficulty] ?? "neutral") : "neutral";

  const inBank = isContestProblemLinkedToBank(contestBinding);
  const saveToBankDisabled = !!frozen || inBank;
  const saveToBankTitle = frozen
    ? t("examEditor.questionLockedReason", "已有考生開始作答，競賽內容已鎖定")
    : inBank
      ? t("examEditor.saveToBankAlreadyInBank", "此題已收錄至題庫")
      : undefined;

  const titleShown =
    (typeof titleLive === "string" && titleLive.trim()) ||
    t("examEditor.codingProblemUntitled", "未定標題的程式題");

  const handleScoreBlur = () => {
    if (!onScoreChange) return;
    const currentScore = score ?? 100;
    const nextScore = Number(scoreDraft ?? currentScore);
    if (!Number.isInteger(nextScore) || nextScore <= 0) {
      setScoreDraft(null);
      return;
    }
    if (nextScore === currentScore) {
      setScoreDraft(null);
      return;
    }

    void onScoreChange(nextScore)
      .then(() => setScoreDraft(null))
      .catch(() => setScoreDraft(currentScore));
  };

  const statusText =
    autoSave.globalStatus === "saving"
      ? t("examWorkspace.publish.saving", "儲存中…")
      : autoSave.globalStatus === "saved"
        ? t("examWorkspace.publish.saved", "已儲存")
        : autoSave.globalStatus === "error"
          ? t("answering.status.error", "儲存失敗")
          : null;

  const tabs: Array<{ id: CodingTabId; label: string; cue: string }> = [
    {
      id: "preview",
      label: t("examEditor.tabPreview", "預覽"),
      cue: t(
        "examEditor.codingTabPreviewHint",
        "目前為學生作答預覽視角；切至右側分頁即可直接編輯題敘、測資或語言設定",
      ),
    },
    {
      id: "content",
      label: t("examEditor.tabContent", "題目內容"),
      cue: t(
        "examEditor.codingTabContentHint",
        "撰寫題目背景、輸入與輸出格式及範例說明，支援 Markdown 與數學公式",
      ),
    },
    {
      id: "testCases",
      label: t("examEditor.tabTestCases", "測資"),
      cue: t(
        "examEditor.codingTabTestCasesHint",
        "管理公開範例與隱藏評測測資，系統將依通過比例自動計分",
      ),
    },
    {
      id: "basic",
      label: t("examEditor.tabBasicInfo", "基本資訊"),
      cue: t(
        "examEditor.codingTabBasicHint",
        "調整題目標題、難度標籤與時間／記憶體執行限制",
      ),
    },
    {
      id: "languages",
      label: t("examEditor.tabCodeSettings", "撰寫設定"),
      cue: t(
        "examEditor.codingTabLanguageHint",
        "設定允許作答的程式語言、起始範本或禁／必用關鍵字",
      ),
    },
  ];

  const currentTab = tabs.find((item) => item.id === activeTab) ?? tabs[0];
  const scoreId = `coding-score-${contestProblemId}`;

  return (
    <article className={styles.editor}>
      <header className={styles.editorHeader}>
        <h1>
          <span className={styles.orderLabel}>{orderLabel}.</span>
          <span className={styles.problemTitle} title={titleShown}>
            {titleShown}
          </span>
        </h1>
        {statusText && (
          <span className={styles.saveStatus} data-state={autoSave.globalStatus} role="status">
            {statusText}
          </span>
        )}
        <div className={styles.headerActions}>
          {contestBinding.sourceBank ? (
            <Tag tone="neutral">{contestBinding.sourceBank.name}</Tag>
          ) : !frozen ? (
            <button
              type="button"
              data-navigation=""
              className={styles.actionTextBtn}
              data-testid={`coding-card-save-to-bank-${contestProblemId}`}
              title={saveToBankTitle}
              disabled={saveToBankDisabled}
              onClick={() => {
                if (saveToBankDisabled) return;
                setSaveToBankOpen(true);
              }}
            >
              <DataBase size={13} aria-hidden="true" />
              <span>{t("examEditor.saveToBank", "收錄到題庫")}</span>
            </button>
          ) : null}

          {onDuplicate && !frozen && (
            <button
              type="button"
              className={styles.sheetIconBtn}
              aria-label={t("examEditor.actions.copy", "複製")}
              title={t("examEditor.actions.copy", "複製")}
              data-testid={`coding-card-duplicate-${contestProblemId}`}
              onClick={() => void onDuplicate()}
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          )}
          {onDelete && !frozen && (
            <button
              type="button"
              className={styles.sheetIconBtn}
              aria-label={t("examEditor.actions.delete", "刪除")}
              title={t("examEditor.actions.delete", "刪除")}
              data-testid={`coding-card-delete-${contestProblemId}`}
              onClick={() => void handleDelete()}
            >
              <TrashCan size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <div className={styles.metaBar}>
        <div className={styles.metaCluster}>
          {diffMeta && <Tag tone={diffTone}>{diffMeta.label}</Tag>}
          <span className={styles.typeHintText}>
            {t("examEditor.codingModeHint", "學生撰寫程式碼，系統依測資自動判題計分")}
          </span>
        </div>

        {onScoreChange ? (
          <div className={styles.scoreControl}>
            <label htmlFor={scoreId} className={styles.scoreLabel}>
              {t("examEditor.maxScoreFieldLabel", "配分")}
            </label>
            <input
              id={scoreId}
              data-testid={`coding-score-input-${contestProblemId}`}
              type="number"
              min={1}
              step={1}
              className={styles.scoreInput}
              value={scoreDraft ?? score ?? 100}
              disabled={frozen}
              onChange={(event) => setScoreDraft(event.target.value)}
              onBlur={handleScoreBlur}
            />
            <span className={styles.scoreUnit}>
              {t("examEditor.scoreLabel", "分")}
            </span>
          </div>
        ) : score != null ? (
          <span className={styles.scoreUnit}>
            {t("examEditor.scoreUnit", "{{score}} 分", { score: formatScoreCompact(score) })}
          </span>
        ) : null}
      </div>

      <section className={styles.tabSection}>
        <div
          role="tablist"
          aria-label={t("examEditor.problemEditTabs", "題目編輯分頁")}
          className={styles.tabBar}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-navigation=""
              aria-selected={activeTab === tab.id}
              className={styles.tabButton}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className={styles.tabCue}>{currentTab.cue}</p>
        <div role="tabpanel" className={styles.tabPanel}>
          {activeTab === "preview" && <ProblemPreview problem={previewData} compact />}
          {activeTab === "content" && <ContentSection directEdit />}
          {activeTab === "testCases" && <TestCasesSection />}
          {activeTab === "basic" && <BasicInfoSection directEdit />}
          {activeTab === "languages" && <LanguageConfigSection />}
        </div>
      </section>

      {onNavigate && (
        <nav
          className={styles.problemNavigation}
          aria-label={t("workbench.edit.questionNavigation", "切換題目")}
        >
          <Button
            kind="ghost"
            size="sm"
            data-navigation=""
            disabled={!prevLabel}
            onClick={() => onNavigate("prev")}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>
              {prevLabel
                ? t("workbench.edit.previousLabel", "上一題 {{label}}", { label: prevLabel })
                : t("workbench.edit.previous", "上一題")}
            </span>
          </Button>
          <Button
            kind="ghost"
            size="sm"
            data-navigation=""
            disabled={!nextLabel}
            onClick={() => onNavigate("next")}
          >
            <span>
              {nextLabel
                ? t("workbench.edit.nextLabel", "下一題 {{label}}", { label: nextLabel })
                : t("workbench.edit.next", "下一題")}
            </span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        </nav>
      )}

      <SaveToBankModal
        open={saveToBankOpen}
        onClose={() => setSaveToBankOpen(false)}
        sourceType="problem"
        sourceId={problemId}
        sourceTitle={titleShown}
        onSaved={onSaveToBankSuccess}
      />
      <ConfirmModal {...modalProps} />
    </article>
  );
};

export default CodingProblemTabbedEditor;
