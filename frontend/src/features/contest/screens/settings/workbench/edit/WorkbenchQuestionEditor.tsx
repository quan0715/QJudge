import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Button,
  Checkbox,
  IconButton,
  InlineNotification,
  NumberInput,
  RadioButton,
  Tag,
} from "@carbon/react";
import { Add, ArrowLeft, ArrowRight, Copy, DocumentAdd, TrashCan } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type {
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import type {
  ExistingGradesAction,
  ExamQuestionUpsertPayload,
} from "@/infrastructure/api/repositories";
import {
  ALLOWED_TYPE_SWITCHES,
  isChoiceType,
  toFormState,
  toLockedGradingPayload,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { GlobalSaveStatus } from "@/shared/ui/autoSave";
import { WorkbenchQuestionTypeMenu } from "./WorkbenchQuestionTypeMenu";
import WorkbenchMarkdownField from "./WorkbenchMarkdownField";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import {
  OpenAnswerDocumentEditor,
  createEmptyOpenAnswerDocument,
} from "@/shared/ui/editor";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import { useQuestionDraft } from "./useQuestionDraft";
import { classifyLockedQuestionSave } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { LockedSavePanel } from "./LockedSavePanel";
import type { QuestionAnswerSummary } from "./questionAnswerSummary";
import { formatScore } from "@/shared/utils/scoreFormat";
import styles from "./WorkbenchEdit.module.scss";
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
      if (dirtyRef.current && !(await actions.confirmDiscard()))
        throw new Error("Unsaved locked changes kept");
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
  return (
    <article className={styles.editor}>
      {locked && !compact && !workspace && (
        <InlineNotification
          className={styles.lockedNotice}
          kind="warning"
          lowContrast
          hideCloseButton
          title={t(
            "workbench.edit.lockedNotice",
            "已有考生開始作答，題目內容已鎖定。仍可修正參考答案、配分與詳解；這類變更改為手動儲存，儲存前會先說明對既有批改的影響。",
          )}
        />
      )}

      {(
        <header className={styles.editorHeader}>
          {!compact && <h1>
            <span className={styles.questionLabel}>{label}</span>
            <span className={styles.questionTitle} title={form.prompt}>
              {form.prompt.split("\n")[0]}
            </span>
          </h1>}
          {locked && draft.dirty ? (
            <>
              <Tag type="gray" size="sm">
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
            <GlobalSaveStatus status={saveStatus} />
          )}

          <div className={styles.questionActions}>
            {!locked && <IconButton kind="ghost" size="sm"
              label={t("workbench.edit.duplicate", "複製這題")}
              onClick={() => { void actions.duplicate(question.id); }}><Copy size={16} /></IconButton>}
            <IconButton kind="ghost" size="sm"
              label={t("workbench.edit.saveToBank", "收錄到題庫")}
              onClick={() => actions.saveToBank(question)}><DocumentAdd size={16} /></IconButton>
            {!locked && <IconButton kind="ghost" size="sm"
              label={t("workbench.edit.deleteQuestion", "刪除這題")}
              onClick={() => { void actions.remove(question.id); }}><TrashCan size={16} /></IconButton>}
          </div>
        </header>
      )}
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
          <Button kind="ghost" size="sm" onClick={onGradeQuestion}>
            {workspace ? t("examWorkspace.compose.gradeQuestion") : t("workbench.edit.goGrade", "到批改模式看這題")}
          </Button>
          {impactError && (
            <Button kind="ghost" size="sm" onClick={onRetryImpact}>
              {t("workbench.edit.retryImpact", "重新載入作答統計")}
            </Button>
          )}
        </section>
      )}
      <div className={styles.settingsRow}>
        <div role="group" aria-label={t("workbench.edit.type", "題型")}>
          <div className={styles.typeLabel}>{t("workbench.edit.type", "題型")}</div>
          <WorkbenchQuestionTypeMenu
            questionsOnly
            value={form.questionType}
            allowedTypes={ALLOWED_TYPE_SWITCHES[form.questionType]}
            disabled={locked}
            onAdd={(choice) => { if (choice.kind === "question") switchType(choice.type); }}
          />
        </div>
        <NumberInput
          id={`score-${question.id}`}
          label={t("workbench.edit.score", "配分")}
          min={0}
          value={form.score}
          allowEmpty
          invalid={draft.error === "invalidScore"}
          invalidText={t("workbench.edit.invalidScore", "配分必須大於 0")}
          onChange={(_, data) =>
            setForm((p) => ({ ...p, score: String(data.value) }))
          }
        />
      </div>
      <section
        className={`${styles.field} ${highlightField === "prompt" ? styles.highlightField : ""}`}
        aria-label={t("workbench.edit.prompt", "題目敘述")}
      >
        <h2>{t("workbench.edit.prompt", "題目敘述")}</h2>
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
            value={form.prompt}
            onChange={(value) => setForm((p) => ({ ...p, prompt: value }))}
          />
        )}
      </section>
      <section
        className={`${styles.field} ${highlightField === "answer" || highlightField === "options" ? styles.highlightField : ""}`}
        aria-label={
          isChoiceType(form.questionType)
            ? t("workbench.edit.optionsAnswer", "選項與正確答案")
            : t("workbench.edit.reference", "評分參考答案")
        }
      >
        <h2>
          {isChoiceType(form.questionType)
            ? t("workbench.edit.optionsAnswer", "選項與正確答案")
            : t("workbench.edit.reference", "評分參考答案")}
        </h2>
        {(highlightField === "answer" || highlightField === "options") && (
          <p className={styles.checkHint}>
            {t("workbench.edit.autoResolve", "改好後這一項會自動消失")}
          </p>
        )}
        {isChoiceType(form.questionType) ? (
          <>
            {form.options.map((option, index) => {
              const letter = String.fromCharCode(65 + index);
              const correct =
                form.questionType === "multiple_choice"
                  ? form.multiAnswerIndexes.includes(String(index))
                  : form.singleAnswerIndex === String(index);
              return (
                <div
                  className={styles.optionRow}
                  key={index}
                >
                  {form.questionType === "multiple_choice" ? (
                    <Checkbox
                      id={`answer-${question.id}-${index}`}
                      labelText={letter}
                      checked={correct}
                      onChange={(_, data) =>
                        setForm((p) => ({
                          ...p,
                          multiAnswerIndexes: data.checked
                            ? [...p.multiAnswerIndexes, String(index)]
                            : p.multiAnswerIndexes.filter(
                                (v) => v !== String(index),
                              ),
                        }))
                      }
                    />
                  ) : (
                    <RadioButton
                      id={`answer-${question.id}-${index}`}
                      name={`answer-${question.id}`}
                      value={String(index)}
                      labelText={letter}
                      checked={correct}
                      onChange={() =>
                        setForm((p) => ({
                          ...p,
                          singleAnswerIndex: String(index),
                        }))
                      }
                    />
                  )}
                  <WorkbenchMarkdownField
                    id={`option-${question.id}-${index}`}
                    suffix={correct ? <Tag type="green" size="sm">
                      {t("workbench.edit.correctAnswer", "正確答案")}
                    </Tag> : undefined}
                    labelText={t("workbench.edit.option", "選項 {{letter}}", {
                      letter,
                    })}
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
                  {!locked && form.questionType !== "true_false" && (
                    <IconButton
                      className={styles.optionAction}
                      kind="ghost"
                      size="sm"
                      label={t(
                        "workbench.edit.deleteOption",
                        "刪除選項 {{letter}}",
                        { letter },
                      )}
                      disabled={form.options.length <= 2}
                      onClick={() => removeOption(index)}
                    >
                      <TrashCan size={16} />
                    </IconButton>
                  )}
                </div>
              );
            })}
            {!locked && form.questionType !== "true_false" && (
              <Button
                kind="ghost"
                size="sm"
                renderIcon={Add}
                onClick={() =>
                  setForm((p) => ({ ...p, options: [...p.options, ""] }))
                }
              >
                {t("workbench.edit.addOption", "新增選項")}
              </Button>
            )}
          </>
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
        className={styles.field}
        aria-label={t("workbench.edit.explanation", "詳解")}
      >
        <h2>{t("workbench.edit.explanation", "詳解")}</h2>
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
            renderIcon={ArrowLeft}
            disabled={!prevLabel}
            onClick={() => {
              if (locked) onNavigate("prev");
              else
                void draft
                  .flush()
                  .then(() => onNavigate("prev"))
                  .catch(() => {});
            }}
          >
            {prevLabel ? t("workbench.edit.previousLabel", "上一題 {{label}}", { label: prevLabel }) : t("workbench.edit.previous", "上一題")}
          </Button>
          <Button
            kind="ghost"
            size="sm"
            renderIcon={ArrowRight}
            disabled={!nextLabel}
            onClick={() => {
              if (locked) onNavigate("next");
              else
                void draft
                  .flush()
                  .then(() => onNavigate("next"))
                  .catch(() => {});
            }}
          >
            {nextLabel ? t("workbench.edit.nextLabel", "下一題 {{label}}", { label: nextLabel }) : t("workbench.edit.next", "下一題")}
          </Button>
        </nav>
      )}
    </article>
  );
}
