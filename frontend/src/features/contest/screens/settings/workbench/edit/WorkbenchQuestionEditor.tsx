import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Add,
  ArrowLeft,
  ArrowRight,
  Copy,
  DocumentAdd,
  TrashCan,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type {
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import type {
  ExamQuestionUpsertPayload,
  ExistingGradesAction,
} from "@/infrastructure/api/repositories";
import {
  ALLOWED_TYPE_SWITCHES,
  isChoiceType,
  toFormState,
  toLockedGradingPayload,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { classifyLockedQuestionSave } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import {
  OpenAnswerDocumentEditor,
  createEmptyOpenAnswerDocument,
} from "@/shared/ui/editor";
import { Button, Tag } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { formatScore } from "@/shared/utils/scoreFormat";
import { EditSaveStatus } from "./EditSaveStatus";
import { LockedSavePanel } from "./LockedSavePanel";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import WorkbenchMarkdownField from "./WorkbenchMarkdownField";
import { WorkbenchQuestionTypeMenu } from "./WorkbenchQuestionTypeMenu";
import type { QuestionAnswerSummary } from "./questionAnswerSummary";
import { useQuestionDraft } from "./useQuestionDraft";
import styles from "./WorkbenchEdit.module.scss";

const DEFAULT_TYPE_HINTS: Record<ExamQuestionType, string> = {
  single_choice: "學生擇一作答・系統自動計分",
  multiple_choice: "學生可複選・系統自動計分",
  true_false: "是非二選一・系統自動計分",
  short_answer: "短句作答・考後對照參考答案批改",
  essay: "申論長文・考後由教師或 AI 輔助批改",
};

export interface WorkbenchQuestionEditorProps {
  question: ExamQuestion;
  label: string;
  locked: boolean;
  workspace?: boolean;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate(direction: "prev" | "next"): void;
  actions: WorkbenchEditActions;
  saveStatus: ToolbarSaveStatus;
  compact?: boolean;
  answerSummary?: QuestionAnswerSummary;
  answerCounts?: { total: number; graded: number } | null;
  highlightField?: "answer" | "prompt" | "options";
  impactError?: boolean;
  onRetryImpact?: () => void;
  onGradeQuestion?: () => void;
  registerFlush?: (flush: (() => Promise<void>) | null) => void;
}

export function WorkbenchQuestionEditor({
  question,
  label,
  locked,
  workspace = false,
  prevLabel,
  nextLabel,
  onNavigate,
  actions,
  saveStatus,
  compact = false,
  registerFlush,
  answerSummary,
  answerCounts,
  impactError,
  onRetryImpact,
  onGradeQuestion,
  highlightField,
}: WorkbenchQuestionEditorProps) {
  const { t } = useTranslation("contest");
  const saveAction = useRef<ExistingGradesAction | undefined>(undefined);
  const save = useCallback(
    (payload: Partial<ExamQuestionUpsertPayload>) =>
      locked
        ? actions.saveQuestion(
            question.id,
            toLockedGradingPayload(payload as ExamQuestionUpsertPayload),
            saveAction.current,
          )
        : actions.saveQuestion(question.id, payload),
    [actions, question.id, locked],
  );
  const [manualSaving, setManualSaving] = useState(false);
  const draft = useQuestionDraft(question, {
    autosave: !locked,
    requireScore: true,
    save,
  });
  const { form, setForm } = draft;
  const dirtyRef = useRef(draft.dirty);
  useLayoutEffect(() => {
    dirtyRef.current = draft.dirty;
  });
  useEffect(() => {
    const leaveLocked = async () => {
      if (dirtyRef.current && !(await actions.confirmDiscard())) {
        throw new Error("Unsaved locked changes kept");
      }
    };
    registerFlush?.(locked ? leaveLocked : draft.flush);
    return () => registerFlush?.(null);
  }, [draft.flush, locked, registerFlush, actions]);

  const switchType = (type: ExamQuestionType) =>
    setForm((p) => ({
      ...p,
      questionType: type,
      singleAnswerIndex:
        type === "single_choice"
          ? (p.multiAnswerIndexes[0] ?? "")
          : p.singleAnswerIndex,
      multiAnswerIndexes:
        type === "multiple_choice" && p.singleAnswerIndex !== ""
          ? [p.singleAnswerIndex]
          : p.multiAnswerIndexes,
      essayReferenceAnswer:
        type === "essay" ? p.shortAnswer : p.essayReferenceAnswer,
      shortAnswer:
        type === "short_answer" ? p.essayReferenceAnswer : p.shortAnswer,
    }));

  const removeOption = (index: number) =>
    setForm((p) => ({
      ...p,
      options: p.options.filter((_, i) => i !== index),
      singleAnswerIndex:
        p.singleAnswerIndex === "" || Number(p.singleAnswerIndex) === index
          ? ""
          : String(
              Number(p.singleAnswerIndex) -
                (Number(p.singleAnswerIndex) > index ? 1 : 0),
            ),
      multiAnswerIndexes: p.multiAnswerIndexes
        .filter((v) => Number(v) !== index)
        .map((v) => String(Number(v) - (Number(v) > index ? 1 : 0))),
    }));

  const original = toFormState(question);
  const dirtyCount = Object.keys(original).filter(
    (key) =>
      JSON.stringify(original[key as keyof typeof original]) !==
      JSON.stringify(form[key as keyof typeof form]),
  ).length;
  const impact = classifyLockedQuestionSave(
    original,
    form,
    answerCounts ?? null,
  );

  const scoreId = `score-${question.id}`;
  const choiceHint =
    form.questionType === "multiple_choice"
      ? t(
          "workbench.edit.choiceMultipleHint",
          "可勾選多個字母圓標作為正確答案（學生可複選）",
        )
      : form.questionType === "true_false"
        ? t(
            "workbench.edit.choiceTrueFalseHint",
            "點選左側 A 或 B 指定這題的正確答案",
          )
        : t(
            "workbench.edit.choiceSingleHint",
            "點選左側字母圓標即可指定正確答案（學生僅能擇一）",
          );

  const content = (
    <article className={styles.editor}>
      {locked && !compact && !workspace && (
        <div className={styles.noticeBanner} role="status">
          {t(
            "workbench.edit.lockedNotice",
            "已有考生開始作答，題目內容已鎖定。仍可修正參考答案、配分與詳解；這類變更改為手動儲存，儲存前會先說明對既有批改的影響。",
          )}
        </div>
      )}

      <header className={styles.editorHeader}>
        {!compact && (
          <h1>
            <span className={styles.questionLabel}>{label}</span>
            <span className={styles.questionTitle} title={form.prompt}>
              {form.prompt.split("\n")[0]}
            </span>
          </h1>
        )}
        {locked && draft.dirty ? (
          <>
            <Tag tone="neutral">
              {t("workbench.edit.unsaved", "{{count}} 項未儲存", {
                count: dirtyCount,
              })}
            </Tag>
            <Button
              kind="ghost"
              size="sm"
              disabled={manualSaving}
              onClick={draft.reset}
            >
              {t("workbench.edit.discard", "捨棄變更")}
            </Button>
          </>
        ) : (
          <EditSaveStatus status={saveStatus} />
        )}

        <div className={styles.questionActions}>
          {!locked && (
            <button
              type="button"
              className={styles.sheetIconBtn}
              aria-label={t("workbench.edit.duplicate", "複製這題")}
              title={t("workbench.edit.duplicate", "複製這題")}
              onClick={() => {
                void actions.duplicate(question.id);
              }}
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            data-navigation=""
            className={styles.sheetIconBtn}
            aria-label={t("workbench.edit.saveToBank", "收錄到題庫")}
            title={t("workbench.edit.saveToBank", "收錄到題庫")}
            onClick={() => actions.saveToBank(question)}
          >
            <DocumentAdd size={16} aria-hidden="true" />
          </button>
          {!locked && (
            <button
              type="button"
              className={styles.sheetIconBtn}
              aria-label={t("workbench.edit.deleteQuestion", "刪除這題")}
              title={t("workbench.edit.deleteQuestion", "刪除這題")}
              onClick={() => {
                void actions.remove(question.id);
              }}
            >
              <TrashCan size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {locked && (
        <section
          className={styles.answerStats}
          aria-label={t("workbench.edit.answerStats", "作答統計")}
        >
          <div>
            <span>{t("workbench.graded", "已批改")}</span>
            <strong>
              {answerSummary
                ? `${answerSummary.graded} / ${answerSummary.total}`
                : "—"}
            </strong>
          </div>
          <div>
            <span>{t("workbench.average", "平均分數")}</span>
            <strong>
              {answerSummary?.average == null
                ? "—"
                : `${formatScore(answerSummary.average)} / ${question.effectiveMaxScore ?? question.score}`}
            </strong>
          </div>
          <div>
            <span>{t("workbench.rate", "得分率")}</span>
            <strong>
              {answerSummary?.rate == null
                ? "—"
                : `${Math.round(answerSummary.rate * 100)}%`}
            </strong>
          </div>
          <Button kind="ghost" size="sm" data-navigation="" onClick={onGradeQuestion}>
            {workspace
              ? t("examWorkspace.compose.gradeQuestion", "批改這題")
              : t("workbench.edit.goGrade", "到批改模式看這題")}
          </Button>
          {impactError && (
            <Button kind="ghost" size="sm" data-navigation="" onClick={onRetryImpact}>
              {t("workbench.edit.retryImpact", "重新載入作答統計")}
            </Button>
          )}
        </section>
      )}

      <div className={styles.metaBar}>
        <div
          className={styles.metaTypeCluster}
          role="group"
          aria-label={t("workbench.edit.type", "題型")}
        >
          <WorkbenchQuestionTypeMenu
            questionsOnly
            value={form.questionType}
            allowedTypes={ALLOWED_TYPE_SWITCHES[form.questionType]}
            disabled={locked}
            onAdd={(choice) => {
              if (choice.kind === "question") switchType(choice.type);
            }}
          />
          <span className={styles.typeHintText}>
            {t(
              `workbench.edit.typeHints.${form.questionType}`,
              DEFAULT_TYPE_HINTS[form.questionType],
            )}
          </span>
        </div>

        <div className={styles.scoreCluster}>
          <div className={styles.scoreControl}>
            <label htmlFor={scoreId} className={styles.scoreLabel}>
              {t("workbench.edit.score", "配分")}
            </label>
            <input
              id={scoreId}
              type="number"
              min={0}
              step="any"
              className={styles.scoreInput}
              value={form.score}
              aria-invalid={draft.error === "invalidScore"}
              onChange={(event) =>
                setForm((p) => ({ ...p, score: event.target.value }))
              }
            />
            <span className={styles.scoreUnit}>
              {t("workbench.edit.scoreUnit", "分")}
            </span>
          </div>
          {draft.error === "invalidScore" && (
            <span className={styles.inlineError}>
              {t("workbench.edit.invalidScore", "配分必須大於 0")}
            </span>
          )}
        </div>
      </div>

      <section
        className={`${styles.field} ${highlightField === "prompt" ? styles.highlightField : ""}`}
        aria-label={t("workbench.edit.prompt", "題目敘述")}
      >
        <div className={styles.sectionHead}>
          <h2>{t("workbench.edit.prompt", "題目敘述")}</h2>
          {!locked && (
            <p className={styles.sectionCue}>
              {t(
                "workbench.edit.promptHint",
                "支援 Markdown 語法、程式碼區塊與數學公式（$...$）",
              )}
            </p>
          )}
        </div>
        {highlightField === "prompt" && (
          <p className={styles.checkHint}>
            {t("workbench.edit.autoResolve", "改好後這一項會自動消失")}
          </p>
        )}
        {locked ? (
          <MarkdownRenderer>{form.prompt}</MarkdownRenderer>
        ) : (
          <WorkbenchMarkdownField
            id={`prompt-${question.id}`}
            labelText={t("workbench.edit.prompt", "題目敘述")}
            placeholder={t("workbench.edit.promptPlaceholder", "點此撰寫題目內容…")}
            value={form.prompt}
            onChange={(value) => setForm((p) => ({ ...p, prompt: value }))}
          />
        )}
      </section>

      <section
        className={`${styles.field} ${
          highlightField === "answer" || highlightField === "options"
            ? styles.highlightField
            : ""
        }`}
        aria-label={
          isChoiceType(form.questionType)
            ? t("workbench.edit.optionsAnswer", "選項與正確答案")
            : t("workbench.edit.reference", "評分參考答案")
        }
      >
        <div className={styles.sectionHead}>
          <h2>
            {isChoiceType(form.questionType)
              ? t("workbench.edit.optionsAnswer", "選項與正確答案")
              : t("workbench.edit.reference", "評分參考答案")}
          </h2>
          {!locked && (
            <p className={styles.sectionCue}>
              {isChoiceType(form.questionType)
                ? choiceHint
                : t(
                    "workbench.edit.referenceHint",
                    "學生交卷前看不到；考後將顯示於批改畫面，並作為 AI 輔助評分依據",
                  )}
            </p>
          )}
        </div>
        {(highlightField === "answer" || highlightField === "options") && (
          <p className={styles.checkHint}>
            {t("workbench.edit.autoResolve", "改好後這一項會自動消失")}
          </p>
        )}
        {isChoiceType(form.questionType) ? (
          <div className={styles.optionList}>
            {form.options.map((option, index) => {
              const letter = String.fromCharCode(65 + index);
              const isMulti = form.questionType === "multiple_choice";
              const correct = isMulti
                ? form.multiAnswerIndexes.includes(String(index))
                : form.singleAnswerIndex === String(index);
              return (
                <div
                  className={styles.optionCard}
                  data-correct={correct || undefined}
                  key={index}
                >
                  <label
                    className={styles.optionChoiceControl}
                    data-checked={correct || undefined}
                    title={
                      isMulti
                        ? t("workbench.edit.choiceMultipleHint", "可勾選多個字母圓標作為正確答案（學生可複選）")
                        : t("workbench.edit.choiceSingleHint", "點選左側字母圓標即可指定正確答案（學生僅能擇一）")
                    }
                  >
                    <input
                      id={`answer-${question.id}-${index}`}
                      type={isMulti ? "checkbox" : "radio"}
                      name={isMulti ? undefined : `answer-${question.id}`}
                      value={String(index)}
                      aria-label={letter}
                      className={styles.srOnlyInput}
                      checked={correct}
                      onChange={(event) => {
                        if (isMulti) {
                          const isChecked = event.target.checked;
                          setForm((p) => ({
                            ...p,
                            multiAnswerIndexes: isChecked
                              ? [...p.multiAnswerIndexes, String(index)]
                              : p.multiAnswerIndexes.filter(
                                  (v) => v !== String(index),
                                ),
                          }));
                        } else {
                          setForm((p) => ({
                            ...p,
                            singleAnswerIndex: String(index),
                          }));
                        }
                      }}
                    />
                    <span aria-hidden="true">{letter}</span>
                  </label>

                  <div className={styles.optionBody}>
                    <WorkbenchMarkdownField
                      id={`option-${question.id}-${index}`}
                      minHeight="76px"
                      suffix={
                        correct ? (
                          <Tag tone="success">
                            {t("workbench.edit.correctAnswer", "正確答案")}
                          </Tag>
                        ) : undefined
                      }
                      labelText={t("workbench.edit.option", "選項 {{letter}}", {
                        letter,
                      })}
                      placeholder={t(
                        "workbench.edit.optionPlaceholder",
                        "點此輸入選項內容…",
                      )}
                      value={option}
                      disabled={locked || form.questionType === "true_false"}
                      invalid={!option.trim()}
                      invalidText={t(
                        "workbench.edit.blankOption",
                        "選項文字不可空白",
                      )}
                      onChange={(value) =>
                        setForm((p) => ({
                          ...p,
                          options: p.options.map((v, i) =>
                            i === index ? value : v,
                          ),
                        }))
                      }
                    />
                  </div>

                  {!locked && form.questionType !== "true_false" && (
                    <button
                      type="button"
                      className={styles.sheetIconBtn}
                      aria-label={t(
                        "workbench.edit.deleteOption",
                        "刪除選項 {{letter}}",
                        { letter },
                      )}
                      title={t(
                        "workbench.edit.deleteOption",
                        "刪除選項 {{letter}}",
                        { letter },
                      )}
                      disabled={form.options.length <= 2}
                      onClick={() => removeOption(index)}
                    >
                      <TrashCan size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
            {!locked && form.questionType !== "true_false" && (
              <button
                type="button"
                className={styles.addOptionButton}
                onClick={() =>
                  setForm((p) => ({ ...p, options: [...p.options, ""] }))
                }
              >
                <Add size={15} aria-hidden="true" />
                <span>{t("workbench.edit.addOption", "新增選項")}</span>
              </button>
            )}
          </div>
        ) : form.answerFormat === "open_document" ? (
          <OpenAnswerDocumentEditor
            value={
              form.referenceAnswerDocument ?? createEmptyOpenAnswerDocument()
            }
            onChange={(document) =>
              setForm((p) => ({ ...p, referenceAnswerDocument: document }))
            }
            ariaLabel={t("workbench.edit.reference", "評分參考答案")}
          />
        ) : (
          <WorkbenchMarkdownField
            id={`reference-${question.id}`}
            labelText={t("workbench.edit.reference", "評分參考答案")}
            placeholder={t(
              "workbench.edit.referencePlaceholder",
              "點此填寫評分標準、關鍵字或參考解法…",
            )}
            value={
              form.questionType === "essay"
                ? form.essayReferenceAnswer
                : form.shortAnswer
            }
            onChange={(value) =>
              setForm((p) => ({
                ...p,
                ...(p.questionType === "essay"
                  ? { essayReferenceAnswer: value }
                  : { shortAnswer: value }),
              }))
            }
          />
        )}
      </section>

      <section
        className={`${styles.field} ${styles.fieldDivider}`}
        aria-label={t("workbench.edit.explanation", "詳解")}
      >
        <div className={styles.sectionHead}>
          <h2>{t("workbench.edit.explanation", "詳解")}</h2>
          {!locked && (
            <p className={styles.sectionCue}>
              {t(
                "workbench.edit.explanationHint",
                "選填；成績公布後顯示給學生複習用",
              )}
            </p>
          )}
        </div>
        {form.answerFormat === "open_document" ? (
          <OpenAnswerDocumentEditor
            value={form.explanationDocument ?? createEmptyOpenAnswerDocument()}
            onChange={(document) =>
              setForm((p) => ({ ...p, explanationDocument: document }))
            }
            ariaLabel={t("workbench.edit.explanation", "詳解")}
          />
        ) : (
          <WorkbenchMarkdownField
            id={`explanation-${question.id}`}
            labelText={t("workbench.edit.explanation", "詳解")}
            placeholder={t(
              "workbench.edit.explanationPlaceholder",
              "選填：點此撰寫解題思路或考後檢討重點…",
            )}
            value={form.explanation}
            onChange={(value) => setForm((p) => ({ ...p, explanation: value }))}
          />
        )}
      </section>

      {locked && draft.dirty && (
        <LockedSavePanel
          impact={impact}
          saving={manualSaving || saveStatus === "saving"}
          onCancel={draft.reset}
          onSave={(action) => {
            saveAction.current = action;
            setManualSaving(true);
            void draft
              .flush()
              .catch(() => {})
              .finally(() => setManualSaving(false));
          }}
        />
      )}

      {!compact && (
        <nav
          className={styles.questionNavigation}
          aria-label={t("workbench.edit.questionNavigation", "切換題目")}
        >
          <Button
            kind="ghost"
            size="sm"
            data-navigation=""
            disabled={!prevLabel}
            onClick={() => {
              if (locked) onNavigate("prev");
              else {
                void draft
                  .flush()
                  .then(() => onNavigate("prev"))
                  .catch(() => {});
              }
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>
              {prevLabel
                ? t("workbench.edit.previousLabel", "上一題 {{label}}", {
                    label: prevLabel,
                  })
                : t("workbench.edit.previous", "上一題")}
            </span>
          </Button>
          <Button
            kind="ghost"
            size="sm"
            data-navigation=""
            disabled={!nextLabel}
            onClick={() => {
              if (locked) onNavigate("next");
              else {
                void draft
                  .flush()
                  .then(() => onNavigate("next"))
                  .catch(() => {});
              }
            }}
          >
            <span>
              {nextLabel
                ? t("workbench.edit.nextLabel", "下一題 {{label}}", {
                    label: nextLabel,
                  })
                : t("workbench.edit.next", "下一題")}
            </span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
        </nav>
      )}
    </article>
  );

  return content;
}
