import { useCallback, useEffect, useId, useMemo, useState, type DragEvent } from "react";
import { Add, Close, Code, Draggable, Search } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ExamQuestionType } from "@/core/entities/contest.entity";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import { QuestionBankPreviewCard } from "@/features/question-banks/components/QuestionBankPreviewCard";
import { getQuestionDisplayTitle } from "@/features/question-banks/components/questionBankProblemManagement.utils";
import { listMine, listQuestions } from "@/infrastructure/api/repositories/questionBank.repository";
import { QUESTION_KIND_ICON, useQuestionTypeLabel } from "@/shared/ui/questionType";
import styles from "./QuestionSourcePanel.module.scss";
import composeStyles from "./CodingCompose.module.scss";
import {
  QUESTION_SOURCE_DRAG_MIME,
  type QuestionSourceBankQuestion,
  type QuestionSourceDragItem,
} from "./questionSource.types";

const QUESTION_TYPE_ORDER: ExamQuestionType[] = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "essay",
];

interface QuestionSourcePanelProps {
  mode: "paper" | "coding";
  initialTab?: "add" | "bank";
  className?: string;
  onClose?: () => void;
  onDragStart?: (item: QuestionSourceDragItem) => void;
  onDragEnd?: () => void;
  onAddType?: (questionType: ExamQuestionType) => void;
  onAddGroup?: () => void;
  onAddBankQuestion?: (item: QuestionSourceBankQuestion) => void;
  /** Click callback for coding template (adds a new blank problem) */
  onAddTemplate?: () => void;
}

const QuestionSourcePanel = ({
  mode,
  initialTab = "add",
  className,
  onClose,
  onDragStart,
  onDragEnd,
  onAddType,
  onAddGroup,
  onAddBankQuestion,
  onAddTemplate,
}: QuestionSourcePanelProps) => {
  const { t } = useTranslation("contest");
  const questionKindLabel = useQuestionTypeLabel();
  const [activeTab, setActiveTab] = useState<"add" | "bank">(initialTab);
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>("");
  const [keyword, setKeyword] = useState("");
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectId = useId();
  const searchId = useId();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const bankCategory = mode === "paper" ? "exam" : "coding";

  const handleDragStart = useCallback(
    (event: DragEvent, item: QuestionSourceDragItem) => {
      onDragStart?.(item);
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(QUESTION_SOURCE_DRAG_MIME, JSON.stringify(item));
    },
    [onDragStart],
  );

  const handleDragEnd = useCallback(() => {
    onDragEnd?.();
  }, [onDragEnd]);

  const loadBanks = useCallback(async () => {
    setLoadingBanks(true);
    setError(null);
    try {
      const mine = await listMine();
      const filtered = mine.filter((bank) => bank.category === bankCategory);
      setBanks(filtered);
      if (filtered.length > 0) {
        setSelectedBankId((prev) => prev || filtered[0].id);
      } else {
        setSelectedBankId("");
      }
    } catch (fetchError) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : t("examEditor.sourceLoadFailed", "載入題庫來源失敗"),
      );
    } finally {
      setLoadingBanks(false);
    }
  }, [bankCategory, t]);

  const loadBankQuestions = useCallback(
    async (bankId: string) => {
      if (!bankId) {
        setQuestions([]);
        return;
      }
      setLoadingQuestions(true);
      setError(null);
      try {
        const rows = await listQuestions(bankId);
        setQuestions(rows.filter((item) => item.questionType === bankCategory));
      } catch (fetchError) {
        setError(
          fetchError instanceof Error
            ? fetchError.message
            : t("examEditor.sourceLoadFailed", "載入題庫來源失敗"),
        );
      } finally {
        setLoadingQuestions(false);
      }
    },
    [bankCategory, t],
  );

  useEffect(() => {
    void loadBanks();
  }, [loadBanks]);

  useEffect(() => {
    if (!selectedBankId) return;
    void loadBankQuestions(selectedBankId);
  }, [loadBankQuestions, selectedBankId]);

  const filteredQuestions = useMemo(() => {
    const normalizedKeyword = keyword.trim().toLowerCase();
    if (!normalizedKeyword) return questions;
    return questions.filter((item) => {
      const title = getQuestionDisplayTitle(item).toLowerCase();
      const prompt = (item.prompt || "").toLowerCase();
      return title.includes(normalizedKeyword) || prompt.includes(normalizedKeyword);
    });
  }, [keyword, questions]);

  const selectedBank = useMemo(
    () => banks.find((bank) => bank.id === selectedBankId) ?? null,
    [banks, selectedBankId],
  );

  const bankContent = (
    <div className={styles.section}>
      <div className={styles.controlGroup}>
        <label htmlFor={selectId} className={styles.controlLabel}>
          {t("examEditor.sourceBankLabel", "題庫")}
        </label>
        <select
          id={selectId}
          data-navigation=""
          className={styles.selectInput}
          value={selectedBankId}
          disabled={loadingBanks || banks.length === 0}
          onChange={(event) => setSelectedBankId(event.target.value)}
        >
          {banks.length === 0 ? (
            <option value="">{t("examEditor.sourceSelectBank", "選擇題庫")}</option>
          ) : (
            banks.map((bank) => (
              <option key={bank.id} value={bank.id}>
                {bank.name}
              </option>
            ))
          )}
        </select>
      </div>

      <div className={styles.controlGroup}>
        <label htmlFor={searchId} className={styles.controlLabel}>
          {t("examEditor.sourceSearch", "搜尋題目")}
        </label>
        <div className={styles.searchWrap}>
          <Search size={14} className={styles.searchIcon} aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            data-navigation=""
            className={styles.searchInput}
            placeholder={t("examEditor.sourceSearchPlaceholder", "搜尋題目")}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
      </div>

      <div className={styles.listArea}>
        {loadingQuestions ? (
          <p className={styles.emptyText} role="status">
            {t("common.saving", "載入中...")}
          </p>
        ) : filteredQuestions.length === 0 ? (
          <p className={styles.emptyText}>
            {t("examEditor.sourceNoQuestions", "目前沒有可拖入的題目")}
          </p>
        ) : (
          filteredQuestions.map((question) => {
            const title = getQuestionDisplayTitle(question);
            const handleClick = () => {
              onAddBankQuestion?.({
                questionBankId: question.bankId,
                questionId: question.bankItemId,
                title,
              });
            };
            const sourceItem: QuestionSourceDragItem = {
              kind: "bank_question",
              category: bankCategory,
              questionBankId: question.bankId,
              questionId: question.bankItemId,
              title,
            };

            if (!selectedBank) return null;

            return (
              <div
                key={question.bankItemId}
                className={styles.previewCardWrap}
                data-testid={`question-source-bank-preview-${question.bankItemId}`}
                draggable
                onDragStart={(event) => handleDragStart(event, sourceItem)}
                onDragEnd={handleDragEnd}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleClick();
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <QuestionBankPreviewCard
                  bank={selectedBank}
                  question={question}
                  onClick={handleClick}
                  iconVariant="neutral"
                  className={styles.previewCard}
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  if (error) {
    return (
      <div className={[styles.root, className].filter(Boolean).join(" ")}>
        {onClose && (
          <header className={composeStyles.drawerHeader}>
            <h2>{t("examEditor.sourceTabAdd", "新增題目")}</h2>
            <button
              type="button"
              data-navigation=""
              className={composeStyles.sheetIconBtn}
              aria-label={t("examEditor.closeSourcePanel", "關閉題目來源")}
              onClick={onClose}
            >
              <Close size={16} aria-hidden="true" />
            </button>
          </header>
        )}
        <p className={styles.errorText}>{error}</p>
      </div>
    );
  }

  const addTabTestId =
    mode === "coding" ? "question-source-tab-coding-add" : "question-source-tab-paper-types";
  const bankTabTestId =
    mode === "coding" ? "question-source-tab-coding-bank" : "question-source-tab-paper-bank";
  const addTabLabel =
    mode === "coding"
      ? t("examEditor.sourceTabAdd", "新增題目")
      : t("examEditor.sourceTabTypes", "題型");

  return (
    <div className={[styles.root, className].filter(Boolean).join(" ")}>
      {onClose && (
        <header className={composeStyles.drawerHeader}>
          <h2>{t("examEditor.sourceTabAdd", "新增題目")}</h2>
          <button
            type="button"
            data-navigation=""
            className={composeStyles.sheetIconBtn}
            aria-label={t("examEditor.closeSourcePanel", "關閉題目來源")}
            onClick={onClose}
          >
            <Close size={16} aria-hidden="true" />
          </button>
        </header>
      )}

      <div
        role="tablist"
        aria-label={t("examEditor.sourceTabs", "題目來源分頁")}
        className={styles.tabBar}
      >
        <button
          type="button"
          role="tab"
          data-navigation=""
          data-testid={addTabTestId}
          aria-selected={activeTab === "add"}
          className={styles.tabButton}
          onClick={() => setActiveTab("add")}
        >
          {addTabLabel}
        </button>
        <button
          type="button"
          role="tab"
          data-navigation=""
          data-testid={bankTabTestId}
          aria-selected={activeTab === "bank"}
          className={styles.tabButton}
          onClick={() => setActiveTab("bank")}
        >
          {t("examEditor.sourceTabBank", "題庫")}
        </button>
      </div>

      {activeTab === "add" ? (
        <div role="tabpanel" className={styles.tabPanelFill}>
          <div className={styles.section}>
            <div className={styles.listArea}>
              {mode === "coding" ? (
                <div data-testid="question-source-coding-template-tile">
                  <button
                    type="button"
                    className={styles.typeItem}
                    draggable
                    onDragStart={(event) =>
                      handleDragStart(event, { kind: "coding_template", title: "Hello World" })
                    }
                    onDragEnd={handleDragEnd}
                    onClick={() => onAddTemplate?.()}
                  >
                    <div className={styles.typeItemMain}>
                      <span className={styles.typeIcon} aria-hidden="true">
                        <Code size={18} />
                      </span>
                      <div className={styles.typeInfo}>
                        <div className={styles.sourceItemTitle}>
                          {t("examEditor.codingTemplate", "程式題")}
                        </div>
                        <div className={styles.typeDesc}>
                          {t("examEditor.codingTemplateDesc", "拖入或點擊以新增一道程式題")}
                        </div>
                      </div>
                    </div>
                    <span className={styles.sourceItemActions} aria-hidden="true">
                      <Draggable size={14} />
                    </span>
                  </button>
                </div>
              ) : (
                <>
                  <div data-testid="question-source-exam-group">
                    <button
                      type="button"
                      className={styles.typeItem}
                      draggable
                      onDragStart={(event) =>
                        handleDragStart(event, {
                          kind: "exam_group",
                          title: t("examEditor.groupBlock", "題組"),
                        })
                      }
                      onDragEnd={handleDragEnd}
                      onClick={() => onAddGroup?.()}
                    >
                      <div className={styles.typeItemMain}>
                        <span className={styles.typeIcon} aria-hidden="true">
                          <Add size={18} />
                        </span>
                        <div className={styles.typeInfo}>
                          <div className={styles.sourceItemTitle}>
                            {t("examEditor.groupBlock", "題組")}
                          </div>
                          <div className={styles.typeDesc}>
                            {t("examEditor.groupBlockDesc", "共同題幹加多個子題")}
                          </div>
                        </div>
                      </div>
                      <span className={styles.sourceItemActions} aria-hidden="true">
                        <Draggable size={14} />
                      </span>
                    </button>
                  </div>
                  {QUESTION_TYPE_ORDER.map((type) => {
                    const Icon = QUESTION_KIND_ICON[type];
                    return (
                      <div key={type} data-testid={`question-source-exam-type-${type}`}>
                        <button
                          type="button"
                          className={styles.typeItem}
                          draggable
                          onDragStart={(event) =>
                            handleDragStart(event, { kind: "exam_type", questionType: type })
                          }
                          onDragEnd={handleDragEnd}
                          onClick={() => onAddType?.(type)}
                        >
                          <div className={styles.typeItemMain}>
                            <span className={styles.typeIcon} aria-hidden="true">
                              <Icon size={18} />
                            </span>
                            <div className={styles.typeInfo}>
                              <div className={styles.sourceItemTitle}>
                                {questionKindLabel(type)}
                              </div>
                              <div className={styles.typeDesc}>
                                {t(`common:questionType.description.${type}`, "")}
                              </div>
                            </div>
                          </div>
                          <span className={styles.sourceItemActions} aria-hidden="true">
                            <Draggable size={14} />
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div role="tabpanel" className={styles.tabPanelFill}>
          {bankContent}
        </div>
      )}
    </div>
  );
};

export default QuestionSourcePanel;
