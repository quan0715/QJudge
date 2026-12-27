import { useId, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@popcornt/ui";
import type { OpenAnswerDocument } from "@/core/entities/contest.entity";
import {
  ALLOWED_TYPE_SWITCHES,
  isChoiceType,
  type QuestionFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import ClickToEditMarkdown from "@/features/contest/components/questionWorkbench/ClickToEditMarkdown";
import { WorkbenchQuestionTypeMenu } from "@/features/contest/screens/settings/workbench/edit/WorkbenchQuestionTypeMenu";
import { OpenAnswerDocumentEditor, OpenAnswerDocumentRenderer, createEmptyOpenAnswerDocument } from "@/shared/ui/editor";
import { Add, Button, Choice, StatusIndicator, TextInput, TrashCan } from "@/shared/ui/kit";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { QuestionType } from "@/shared/ui/questionType";
import type { OpenFinding, QuestionField } from "../../domain/findings";
import type { ProposalBlock } from "../../domain/proposals";
import {
  answerSummary,
  changedFormBlocks,
  correctOptions,
  optionLetter,
  removeOption,
  switchQuestionType,
  toggleCorrectOption,
  writtenAnswer,
} from "../../domain/questionForm";
import { useFindingText } from "../../hooks/useFindingText";
import styles from "./Workspace.module.scss";

export interface QuestionFieldsProps {
  form: QuestionFormState;
  onChange(update: (prev: QuestionFormState) => QuestionFormState): void;
  /** When given, what differs from it is shown next to it. */
  original?: QuestionFormState;
  /** Students have answered: the type and the places of the existing options stay. */
  locked: boolean;
  /** How many options existed when students answered; all of them when left out. */
  lockedOptionCount?: number;
  allowEmptyAnswer: boolean;
  errors?: Partial<Record<ProposalBlock, string>>;
  /** What to look at in this question. Unlike errors, these keep nothing from being saved. */
  findings?: readonly OpenFinding[];
  skipped?: ProposalBlock[];
  onToggleSkipped?(block: ProposalBlock): void;
  /**
   * The way to where formatted documents are edited. When given (null if there
   * is none), the plain texts beside a document cannot be edited here either.
   */
  documentEditor?: ReactNode;
  /** Shown beside the type, such as whether the question is saved. */
  status?: ReactNode;
  /** Shows the question without letting anything be changed. */
  disabled?: boolean;
  /** For `focusQuestionField`. */
  ref?: Ref<HTMLFieldSetElement>;
}

const NO_FINDINGS: readonly OpenFinding[] = [];

/** All fields of one question on one page. It neither saves nor knows who changed what. */
export function QuestionFields({
  form,
  onChange,
  original,
  locked,
  lockedOptionCount = form.options.length,
  allowEmptyAnswer,
  errors = {},
  findings = NO_FINDINGS,
  skipped = [],
  onToggleSkipped,
  documentEditor,
  status,
  disabled = false,
  ref,
}: QuestionFieldsProps) {
  const { t } = useTranslation("agent");
  const id = useId();
  const changed = original ? changedFormBlocks(original, form) : [];
  const isChoice = isChoiceType(form.questionType);
  const isDocument = !isChoice && form.answerFormat === "open_document";
  const textsReadOnly = isDocument && documentEditor !== undefined;
  // Existing mixed-format answers retain their read-only plain text and the full editor link.
  const editDocuments = textsReadOnly && !locked && !disabled && !writtenAnswer(form).trim() && !form.explanation.trim();
  const allowedTypes = ALLOWED_TYPE_SWITCHES[form.questionType];

  const findingsAt = (...fields: QuestionField[]) => findings.filter(({ field }) => fields.includes(field));

  const block = (name: ProposalBlock, title: string) => ({
    title,
    error: errors[name],
    skipped: skipped.includes(name),
    onToggleSkipped:
      onToggleSkipped && (changed.includes(name) || skipped.includes(name))
        ? () => onToggleSkipped(name)
        : undefined,
  });

  const text = (name: string, title: string, value: string, write: (value: string) => Partial<QuestionFormState>) => (
    <ClickToEditMarkdown
      id={`${id}-${name}`}
      labelText={title}
      value={value}
      disabled={disabled || (textsReadOnly && name !== "prompt")}
      onChange={(next) => onChange((prev) => ({ ...prev, ...write(next) }))}
    />
  );

  /** A formatted document next to the plain text of the same field. */
  const withDocument = (document: OpenAnswerDocument | null, plain: string, editor: ReactNode) => (
    <>
      {isDocument && document && (
        <div className={styles.document}>
          <OpenAnswerDocumentRenderer document={document} />
        </div>
      )}
      {!(textsReadOnly && document && !plain.trim()) && editor}
    </>
  );

  /** The old text in front of the editor of the new one. A text that is new has no old one. */
  const compared = (before: string | undefined, now: string, editor: ReactNode, isNew = false) => {
    const differs = before !== undefined && before !== now;
    return (
      <>
        {differs && <BeforeText>{before}</BeforeText>}
        <Replacement active={differs || isNew}>{editor}</Replacement>
      </>
    );
  };

  const promptTitle = t("field.prompt");
  const answerTitle = t(isChoice ? "field.options" : "field.answer");
  const explanationTitle = t("field.explanation");

  return (
    <fieldset ref={ref} className={styles.fields} disabled={disabled}>
      <div className={styles.fieldsHead}>
        {original && original.questionType !== form.questionType && (
          <Before inline>
            <QuestionType type={original.questionType} display="label" />
          </Before>
        )}
        <div data-field="question_type" tabIndex={-1}>
          <WorkbenchQuestionTypeMenu
            questionsOnly
            value={form.questionType}
            allowedTypes={allowedTypes}
            disabled={disabled || locked || allowedTypes.length < 2}
            onAdd={(choice) => {
              if (choice.kind === "question") onChange((prev) => switchQuestionType(prev, choice.type));
            }}
          />
        </div>
        {status}
        <div className={styles.score} data-field="score">
          {/* The input's own label could not stand in front of the old score. */}
          <label htmlFor={`${id}-score`}>{t("field.score")}</label>
          {original && changed.includes("score") && <Before inline>{original.score}</Before>}
          <TextInput
            id={`${id}-score`}
            className={styles.scoreInput}
            label=""
            hideLabel
            type="number"
            min={1}
            step={1}
            value={form.score}
            aria-invalid={errors.score !== undefined || undefined}
            onChange={({ target: { value: score } }) => onChange((prev) => ({ ...prev, score }))}
          />
          <span>{t("field.points")}</span>
          <SkipButton {...block("score", t("field.score"))} />
        </div>
      </div>
      <FindingNotes findings={findingsAt("question_type")} />
      {/* Below the score, at the end of the line above. */}
      <FindingNotes atEnd name={t("field.score")} findings={findingsAt("score")} />
      {errors.score && <FieldError>{errors.score}</FieldError>}

      <Block {...block("prompt", promptTitle)} field="prompt" findings={findingsAt("prompt")}>
        {compared(original?.prompt, form.prompt, text("prompt", promptTitle, form.prompt, (prompt) => ({ prompt })))}
      </Block>

      <Block
        {...block("answer", answerTitle)}
        field="correct_answer"
        findings={findingsAt("options", "correct_answer")}
        action={isDocument && !editDocuments && documentEditor}
      >
        {original && isChoice && answerSummary(original) !== answerSummary(form) && (
          <div className={styles.answerChange}>
            {t("field.correctAnswer")}
            <Before inline>{answerSummary(original) || t("field.unset")}</Before>
            <Replacement active inline>
              {answerSummary(form) || t("field.unset")}
            </Replacement>
          </div>
        )}
        {isChoice ? (
          <>
            <ul className={styles.options} data-field="options" tabIndex={-1}>
              {form.options.map((option, index) => {
                const letter = optionLetter(index);
                const correct = correctOptions(form).includes(String(index));
                const without = removeOption(form, index);
                const multiple = form.questionType === "multiple_choice";
                const removable =
                  form.questionType !== "true_false" &&
                  form.options.length > 2 &&
                  !(locked && index < lockedOptionCount) &&
                  (allowEmptyAnswer || answerSummary(form) === "" || answerSummary(without) !== "");
                const before = original?.options[index];
                return (
                  <li key={index} className={styles.option}>
                    <Choice
                      type={multiple ? "checkbox" : "radio"}
                      name={`${id}-answer`}
                      flush
                      aria-label={t("field.correct", { letter })}
                      checked={correct}
                      disabled={multiple && correct && !allowEmptyAnswer && form.multiAnswerIndexes.length === 1}
                      onChange={() => onChange((prev) => toggleCorrectOption(prev, index))}
                    >
                      {letter}
                    </Choice>
                    <div className={styles.optionText}>
                      {compared(
                        before,
                        option,
                        <ClickToEditMarkdown
                          id={`${id}-option-${index}`}
                          flat
                          minHeight="76px"
                          labelText={t("field.option", { letter })}
                          value={option}
                          disabled={disabled || form.questionType === "true_false"}
                          onChange={(value) =>
                            onChange((prev) => ({
                              ...prev,
                              options: prev.options.map((item, position) => (position === index ? value : item)),
                            }))
                          }
                        />,
                        original !== undefined && before === undefined,
                      )}
                    </div>
                    {removable && (
                      <IconButton
                        kind="ghost"
                        size="sm"
                        label={t("field.removeOption", { letter })}
                        onClick={() => onChange((prev) => removeOption(prev, index))}
                      >
                        <TrashCan size={16} aria-hidden="true" />
                      </IconButton>
                    )}
                  </li>
                );
              })}
              {original?.options.slice(form.options.length).map((option, index) => (
                <li key={`removed-${index}`} className={styles.option}>
                  <BeforeText>{option}</BeforeText>
                </li>
              ))}
            </ul>
            {form.questionType !== "true_false" && (
              <Button
                kind="ghost"
                size="sm"
                className={styles.addOption}
                onClick={() => onChange((prev) => ({ ...prev, options: [...prev.options, ""] }))}
              >
                <Add size={16} aria-hidden="true" />
                {t("field.addOption")}
              </Button>
            )}
          </>
        ) : editDocuments ? (
          <OpenAnswerDocumentEditor
            ariaLabel={answerTitle}
            value={form.referenceAnswerDocument ?? createEmptyOpenAnswerDocument()}
            onChange={(referenceAnswerDocument) => onChange((prev) => ({ ...prev, referenceAnswerDocument }))}
          />
        ) : (
          withDocument(
            form.referenceAnswerDocument,
            writtenAnswer(form),
            compared(
              original && answerSummary(original),
              writtenAnswer(form),
              text("answer", answerTitle, writtenAnswer(form), (value) =>
                form.questionType === "essay" ? { essayReferenceAnswer: value } : { shortAnswer: value },
              ),
            ),
          )
        )}
      </Block>

      <Block
        {...block("explanation", explanationTitle)}
        field="explanation"
        findings={findingsAt("explanation")}
        action={isDocument && !editDocuments && documentEditor}
      >
        {editDocuments ? (
          <OpenAnswerDocumentEditor
            ariaLabel={explanationTitle}
            value={form.explanationDocument ?? createEmptyOpenAnswerDocument()}
            onChange={(explanationDocument) => onChange((prev) => ({ ...prev, explanationDocument }))}
          />
        ) : withDocument(
          form.explanationDocument,
          form.explanation,
          compared(
            original?.explanation,
            form.explanation,
            text("explanation", explanationTitle, form.explanation, (explanation) => ({ explanation })),
          ),
        )}
      </Block>
    </fieldset>
  );
}

interface SkipButtonProps {
  title: string;
  skipped: boolean;
  onToggleSkipped?(): void;
}

function SkipButton({ title, skipped, onToggleSkipped }: SkipButtonProps) {
  const { t } = useTranslation("agent");
  if (!onToggleSkipped) return null;
  return (
    <Button
      kind="ghost"
      size="sm"
      aria-label={t(skipped ? "field.restoreField" : "field.skipField", { field: title })}
      onClick={onToggleSkipped}
    >
      {t(skipped ? "field.restore" : "field.skip")}
    </Button>
  );
}

interface BlockProps extends SkipButtonProps {
  field: QuestionField;
  findings: readonly OpenFinding[];
  error?: string;
  action?: ReactNode;
  children: ReactNode;
}

function Block({ field, findings, error, action, children, ...skip }: BlockProps) {
  return (
    <section className={styles.block} aria-label={skip.title} data-field={field} tabIndex={-1}>
      <div className={styles.blockHead}>
        <h3>{skip.title}</h3>
        {action}
        <SkipButton {...skip} />
      </div>
      <FindingNotes findings={findings} />
      {children}
      {error && <FieldError>{error}</FieldError>}
    </section>
  );
}

interface FindingNotesProps {
  findings: readonly OpenFinding[];
  /** The field, where only the position tells. */
  name?: string;
  atEnd?: boolean;
}

function FindingNotes({ findings, name, atEnd }: FindingNotesProps) {
  const { t } = useTranslation("agent");
  const textOf = useFindingText();
  return findings.map((finding, index) => (
    <p key={index} className={styles.finding} data-at-end={atEnd || undefined}>
      <StatusIndicator iconOnly tone="warning">
        {t("workspace.findings")}
      </StatusIndicator>
      {name && <span className={styles.srOnly}>{name}</span>}
      <span>{textOf(finding)}</span>
    </p>
  ));
}

const FieldError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className={styles.error}>
    {children}
  </p>
);

interface VersionProps {
  inline?: boolean;
  children: ReactNode;
}

function Before({ inline, children }: VersionProps) {
  const { t } = useTranslation("agent");
  return (
    <del className={styles.before} data-inline={inline || undefined}>
      <span className={styles.srOnly}>{t("field.before")} </span>
      {children}
    </del>
  );
}

/** Rendered like the text that replaces it. */
const BeforeText = ({ children }: { children: string }) => (
  <Before>
    {children.trim() ? (
      <MarkdownRenderer enableMath enableHighlight>
        {children}
      </MarkdownRenderer>
    ) : (
      "—"
    )}
  </Before>
);

/**
 * What stands in the place of a `Before`. While `active` is off it is a plain
 * box: with another element, an editor inside would close as the teacher types.
 */
function Replacement({ active, inline, children }: VersionProps & { active: boolean }) {
  const { t } = useTranslation("agent");
  return (
    <div
      role={active ? "insertion" : undefined}
      className={active ? styles.after : undefined}
      data-inline={inline || undefined}
    >
      {active && <span className={styles.srOnly}>{t("field.after")} </span>}
      {children}
    </div>
  );
}
