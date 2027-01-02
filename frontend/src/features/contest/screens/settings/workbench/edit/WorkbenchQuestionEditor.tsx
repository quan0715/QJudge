import { DomainEditor } from "@/features/contest/components/assessmentDomains/DomainEditor";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Add, Checkmark, TrashCan } from "@popcornt/ui";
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
  buildPayload,
  isChoiceType,
  toFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { classifyLockedQuestionSave } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import {
  OpenAnswerDocumentEditor,
  createEmptyOpenAnswerDocument,
} from "@/shared/ui/editor";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import { QuestionEditorFrame } from "@/features/contest/components/questionWorkbench/QuestionEditorFrame";
import { useContestTranslations } from "@/features/contest/components/translations/ContestTranslations";
import { QuestionTranslationTab } from "@/features/contest/components/translations/QuestionTranslationTab";
import { QuestionScoreInput } from "@/features/contest/components/questionWorkbench/QuestionScoreInput";
import { EditSaveStatus } from "@/features/contest/components/questionWorkbench/EditSaveStatus";
import { LockedSavePanel } from "./LockedSavePanel";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import ClickToEditMarkdown from "@/features/contest/components/questionWorkbench/ClickToEditMarkdown";
import { WorkbenchQuestionTypeMenu } from "./WorkbenchQuestionTypeMenu";
import { useQuestionDraft } from "./useQuestionDraft";
import styles from "./WorkbenchEdit.module.scss";

export interface WorkbenchQuestionEditorProps {
  contestId?: string;
  question: ExamQuestion;
  label: string;
  locked: boolean;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?(direction: "prev" | "next"): void;
  actions: Pick<WorkbenchEditActions, "saveQuestion" | "duplicate" | "remove"> &
    Partial<Pick<WorkbenchEditActions, "confirmDiscard" | "saveToBank">>;
  bank?: {
    preview: (payload: ExamQuestionUpsertPayload) => ReactNode;
    close: ReactNode;
  };
  saveStatus: ToolbarSaveStatus;
  answerCounts?: { total: number; graded: number } | null;
  highlightField?: "answer" | "prompt" | "options";
  registerFlush?: (flush: (() => Promise<void>) | null, discard?: () => void) => void;
  /** Child questions: the group to go back to. */
  backLabel?: string;
  onBack?: () => void;
}

export function WorkbenchQuestionEditor({
  contestId,
  question,
  label,
  locked,
  prevLabel,
  nextLabel,
  onNavigate,
  actions,
  bank,
  saveStatus,
  registerFlush,
  answerCounts,
  highlightField,
  backLabel,
  onBack,
}: WorkbenchQuestionEditorProps) {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  const saveAction = useRef<ExistingGradesAction | undefined>(undefined);
  const save = useCallback(
    (payload: Partial<ExamQuestionUpsertPayload>) =>
      locked
        ? actions.saveQuestion(
            question.id,
            payload,
            saveAction.current,
          )
        : actions.saveQuestion(question.id, payload),
    [actions, question.id, locked],
  );
  const [manualSaving, setManualSaving] = useState(false);
  const draft = useQuestionDraft(question, {
    autosave: !locked,
    requireScore: !bank,
    save,
  });
  const { form, setForm } = draft;
  const dirtyRef = useRef(draft.dirty);
  useLayoutEffect(() => {
    dirtyRef.current = draft.dirty;
  });
  useEffect(() => {
    const leaveLocked = async () => {
      if (dirtyRef.current && !(await actions.confirmDiscard?.())) {
        throw new Error("Unsaved locked changes kept");
      }
    };
    if (bank) registerFlush?.(draft.flush, draft.discard);
    else registerFlush?.(locked ? leaveLocked : draft.flush);
    return () => registerFlush?.(null);
  }, [draft.flush, draft.discard, locked, registerFlush, actions, bank]);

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

  const score = (
    <QuestionScoreInput
      id={`score-${question.id}`}
      value={form.score}
      invalid={draft.error === "invalidScore"}
      invalidText={t("workbench.edit.invalidScore", "配分必須大於 0")}
      onChange={(value) => setForm((p) => ({ ...p, score: value }))}
    />
  );

  const typeControl = (
    <WorkbenchQuestionTypeMenu
      questionsOnly
      value={form.questionType}
      allowedTypes={ALLOWED_TYPE_SWITCHES[form.questionType]}
      disabled={locked}
      onAdd={(choice) => {
        if (choice.kind === "question") switchType(choice.type);
      }}
    />
  );
  const status =
    locked && draft.dirty ? (
      <>
        <StatusIndicator tone="warning">
          {t("workbench.edit.unsaved", "{{count}} 項未儲存", { count: dirtyCount })}
        </StatusIndicator>
        <Button kind="ghost" size="sm" disabled={manualSaving} onClick={draft.reset}>
          {t("workbench.edit.discard", "捨棄變更")}
        </Button>
      </>
    ) : (
      <EditSaveStatus status={saveStatus} />
    );
  const promptSection = (
      <section
        className={`${styles.field} ${highlightField === "prompt" ? styles.highlightField : ""}`}
        aria-label={t("workbench.edit.prompt", "題目敘述")}
      >
        <div className={styles.sectionHead}>
          <h2>{t("workbench.edit.prompt", "題目敘述")}</h2>
        </div>
        {highlightField === "prompt" && (
          <p className={styles.checkHint}>
            {t("workbench.edit.autoResolve", "改好後這一項會自動消失")}
          </p>
        )}
        <ClickToEditMarkdown
          id={`prompt-${question.id}`}
          labelText={t("workbench.edit.prompt", "題目敘述")}
          placeholder={t("workbench.edit.promptPlaceholder", "點此撰寫題目內容…")}
          value={form.prompt}
          onChange={(value) => setForm((p) => ({ ...p, prompt: value }))}
        />
      </section>
  );
  const answerSection = (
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
                    <ClickToEditMarkdown
                      id={`option-${question.id}-${index}`}
                      flat
                      minHeight="76px"
                      suffix={
                        correct ? (
                          <Checkmark
                            className={styles.correctMark}
                            size={18}
                            aria-label={t("workbench.edit.correctAnswer", "正確答案")}
                          />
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
                      disabled={form.questionType === "true_false"}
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

                  {(!locked || index >= question.options.length) && form.questionType !== "true_false" && (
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
            {form.questionType !== "true_false" && (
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
          <ClickToEditMarkdown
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
  );
  const explanationSection = (
      <section
        className={`${styles.field} ${styles.fieldDivider}`}
        aria-label={t("workbench.edit.explanation", "詳解")}
      >
        <div className={styles.sectionHead}>
          <h2>{t("workbench.edit.explanation", "詳解")}</h2>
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
          <ClickToEditMarkdown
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
  );
  const lockedPanel = locked && draft.dirty ? (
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
  ) : null;
  const navigate = (direction: "prev" | "next") => {
    if (locked) onNavigate?.(direction);
    else void draft.flush().then(() => onNavigate?.(direction)).catch(() => {});
  };

  const choice = isChoiceType(form.questionType);
  return (
    <QuestionEditorFrame
      label={label}
      typeControl={typeControl}
      status={status}
      trailingAction={bank?.close}
      onSaveToBank={actions.saveToBank ? () => actions.saveToBank?.(question) : undefined}
      onDuplicate={() => void actions.duplicate(question.id)}
      onDelete={() => void actions.remove(question.id)}
      score={bank ? undefined : score}
      tabs={[
        ...(contestId ? [{ id: "domains" as const, content: <DomainEditor key={question.id} contestId={contestId} questionId={question.id} /> }] : []),
        {
          id: "content",
          content: (
            <>
              {promptSection}
              {(choice || bank) && answerSection}
            </>
          ),
        },
        ...(!bank && translations ? [{ id: "translation" as const, content: <QuestionTranslationTab key={question.id} questionId={question.id} /> }] : []),
        bank ? {
          id: "preview",
          content: bank.preview(buildPayload(form, false)),
        } : {
          id: "grading",
          content: (
            <>
              {!choice && answerSection}
              {explanationSection}
            </>
          ),
        },
      ]}
      footer={lockedPanel}
      backLabel={backLabel}
      onBack={onBack}
      prevLabel={prevLabel}
      nextLabel={nextLabel}
      onNavigate={onNavigate ? navigate : undefined}
    />
  );
}
