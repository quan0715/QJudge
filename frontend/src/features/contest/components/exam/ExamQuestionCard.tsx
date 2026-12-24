import { IconButton } from "@popcornt/ui";
import { Flag, FlagFilled, Home } from "@/shared/ui/kit/StudentIcons";
import { Choice, SplitView } from "@/shared/ui/kit";
import { QuestionType, useQuestionTypeLabel } from "@/shared/ui/questionType";
import { AnswerRailTarget } from "../workspace/examRailTarget";
import { type FC, memo, useContext, useRef, useLayoutEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type {
  ExamQuestion,
  ExamQuestionAnswerFormat,
  ExamQuestionGroup,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import {
  OpenAnswerDocumentEditor,
  normalizeOpenAnswerDocument,
} from "@/shared/ui/editor";
import { formatScore, formatScoreCompact, roundScore } from "@/features/contest/utils/scoreFormat";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import ExamQuestionPrompt from "./ExamQuestionPrompt";
import ExamQuestionGroupStem from "./ExamQuestionGroupStem";
import { PanelHeader } from "@/shared/layout/PanelHeader";
import { SolverLayout } from "@/shared/layout/SolverLayout";
import { OriginalButton } from "@/shared/ui/questionLanguage/OriginalButton";
import { useQuestionLanguage } from "@/shared/ui/questionLanguage/useQuestionLanguage";
import styles from "./ExamQuestionCard.module.scss";

const OptionMarkdownLabel: FC<{ letter: string; children: string }> = ({
  letter,
  children,
}) => (
  <span className={styles.optionMarkdownLabel}>
    <span className={styles.optionLetter}>{letter}.</span>
    <MarkdownRenderer enableMath enableHighlight className={styles.optionMarkdownContent}>
      {children}
    </MarkdownRenderer>
  </span>
);

/** The question and its group in the reader's language; options and true/false labels keep their order. */
function translatedQuestion(question: ExamQuestion, group: ExamQuestionGroup | undefined, fields?: Record<string, string>) {
  if (!fields) return { question, group };
  return {
    question: {
      ...question,
      prompt: fields.prompt || question.prompt,
      options: question.options.map((option, i) => fields[`option_${i}`] || option),
    },
    group: group && {
      ...group,
      title: fields.group_title || group.title,
      sharedStemMarkdown: fields.group_stem || group.sharedStemMarkdown,
    },
  };
}

interface ExamQuestionCardProps {
  /** "workspace" splits statement and answer into the exam shell's panels. */
  layout?: "card" | "workspace" | "answer";
  /** Workspace only: footer under the statement, e.g. previous / next. */
  footer?: ReactNode;
  onBackToDashboard?: () => void;
  question: ExamQuestion;
  group?: ExamQuestionGroup;
  showGroupStem?: boolean;
  index: number;
  displayLabel?: string;
  groupLabel?: string;
  answer?: unknown;
  onAnswerChange?: (
    questionId: string,
    value: unknown,
    questionType?: ExamQuestionType,
    answerFormat?: ExamQuestionAnswerFormat,
  ) => void;
  onBlur?: (questionId: string) => void;
  readOnly?: boolean;
  isMarked?: boolean;
  onToggleMark?: (id: string) => void;
}

export const ExamQuestionCard: FC<ExamQuestionCardProps> = memo(({
  question: sourceQuestion,
  layout = "card",
  footer,
  onBackToDashboard,
  group: sourceGroup,
  showGroupStem = false,
  index,
  displayLabel,
  groupLabel,
  answer,
  onAnswerChange,
  onBlur,
  readOnly = false,
  isMarked = false,
  onToggleMark,
}) => {
  const { t } = useTranslation(["contest", "common"]);
  const language = useQuestionLanguage(sourceQuestion, sourceQuestion.contestId, sourceQuestion.id);
  const { question, group } = translatedQuestion(sourceQuestion, sourceGroup, language.fields);
  const answerRail = useContext(AnswerRailTarget);
  const questionKindLabel = useQuestionTypeLabel();
  const isObjective = question.questionType === "single_choice"
    || question.questionType === "multiple_choice"
    || question.questionType === "true_false";
  const answerScrollRef = useRef<HTMLDivElement>(null);
  const answerScrollPositions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (answerScrollRef.current) {
      answerScrollRef.current.scrollTop = answerScrollPositions.current.get(question.id) ?? 0;
    }
  }, [question.id]);

  const handleChange = (value: unknown) => {
    onAnswerChange?.(question.id, value, question.questionType, question.answerFormat);
  };

  const handleBlur = () => {
    onBlur?.(question.id);
  };

  const renderSubjectiveInput = () => (
    <OpenAnswerDocumentEditor
      toolbarTarget={layout === "answer" ? answerRail : null}
      toolbarTitle={layout === "answer" ? t("studentWorkspace.answer", "作答") : undefined}
      variant={layout !== "card" ? "paper" : "default"}
      data-testid={`exam-answer-input-${question.id}`}
      value={normalizeOpenAnswerDocument(answer)}
      onChange={handleChange}
      onBlur={handleBlur}
      readOnly={readOnly}
      ariaLabel={t("answering.openAnswer.ariaLabel", "開放題作答紙")}
      placeholder={t("studentWorkspace.editorTools.placeholder")}
    />
  );

  const answerLabel = t("studentWorkspace.answer", "作答");
  const renderAnswerInput = () => {
    if (!isObjective) return renderSubjectiveInput();
    const multi = question.questionType === "multiple_choice";
    const values = Array.isArray(answer) ? (answer as number[]) : [];
    const options = question.questionType === "true_false"
      ? [t("answering.question.trueOption"), t("answering.question.falseOption")]
      : question.options;
    const choose = (i: number, checked: boolean) => {
      if (!multi) return handleChange(i);
      handleChange(checked ? [...values, i].sort((a, b) => a - b) : values.filter((v) => v !== i));
    };
    return (
      <section className={styles.choices} aria-label={answerLabel}>
        {options.map((option, i) => (
          <Choice
            variant="outlined"
            key={i}
            type={multi ? "checkbox" : "radio"}
            name={question.id}
            data-testid={`exam-answer-option-${question.id}-${i}`}
            disabled={readOnly}
            onBlur={handleBlur}
            checked={multi ? values.includes(i) : answer != null && Number(answer) === i}
            onChange={(event) => choose(i, event.target.checked)}
          >
            {question.questionType === "true_false"
              ? option
              : <OptionMarkdownLabel letter={String.fromCharCode(65 + i)}>{option}</OptionMarkdownLabel>}
          </Choice>
        ))}
      </section>
    );
  };

  const markButton = !readOnly && onToggleMark ? (
    <button
      className={`${styles.markBtn} ${isMarked ? styles.markBtnActive : ""}`}
      onClick={() => onToggleMark(question.id)}
      aria-label={t("answering.mark.toggle")}
      type="button"
    >
      {isMarked ? <FlagFilled size={16} /> : <Flag size={16} />}
      <span>{t("answering.mark.toggle")}</span>
    </button>
  ) : null;

  if (layout === "answer") {
    const statement = (
      <section className={styles.pane} aria-label={t("answering.workspace.statement", "題目內容")} data-testid={`exam-question-card-${question.id}`}>
        {language.translated && <div className={styles.languageRow}><OriginalButton language={language} /></div>}
        {group && showGroupStem && <ExamQuestionGroupStem group={group} label={groupLabel} compactScore />}
        <ExamQuestionPrompt content={question.prompt} compact prominent emptyText={t("answering.question.promptEmpty")} />
        {footer}
      </section>
    );

    if (isObjective) {
      return (
        <div key={question.id} className={styles.reading} data-exam-reading="">
          {statement}
          {renderAnswerInput()}
        </div>
      );
    }

    return (
      <SplitView
        className={styles.workArea}
        label={t("studentWorkspace.resizeStatement", "調整題目區寬度")}
        storageKey="edu_exam_statement_split"
        defaultRatio={0.42}
        minRatio={0.25}
        maxRatio={0.75}
        start={statement}
        end={
          <section
            className={styles.pane}
            aria-label={answerLabel}
            ref={answerScrollRef}
            onScroll={(event) => answerScrollPositions.current.set(question.id, event.currentTarget.scrollTop)}
          >
            <div key={question.id} className={styles.paper}>{renderSubjectiveInput()}</div>
          </section>
        }
      />
    );
  }

  if (layout === "workspace") {
    const statement = (
      <>
        {group && showGroupStem && <ExamQuestionGroupStem group={group} label={groupLabel} compactScore />}
        <div className={styles.header}>
          <span className={styles.label}>
            {t("answering.submit.questionPreview", { index: displayLabel ?? index + 1 })}
            <span className={styles.typeChip}><QuestionType type={question.questionType} display="label" /></span>
          </span>
          <div className={styles.headerRight}>
            <OriginalButton language={language} />
            {onBackToDashboard && <IconButton kind="ghost" size="sm" label={t("contestShell.backToContestHome", "返回競賽主頁")} onClick={onBackToDashboard}><Home size={16} /></IconButton>}
            {!readOnly && onToggleMark && (
              <IconButton
                kind="ghost"
                size="sm"
                className={isMarked ? styles.markBtnActive : undefined}
                onClick={() => onToggleMark(question.id)}
                label={t("answering.mark.toggle")}
                aria-pressed={isMarked}
                type="button"
              >
                {isMarked ? <FlagFilled size={16} /> : <Flag size={16} />}
              </IconButton>
            )}
            <span className={styles.score}>{formatScoreCompact(question.score)} {t("scoreboard.status.pts")}</span>
          </div>
        </div>
        <ExamQuestionPrompt content={question.prompt} emptyText={t("answering.question.promptEmpty")} />
      </>
    );
    return (
      <div className={styles.workspace} data-testid={`exam-question-card-${question.id}`}>
        <SolverLayout
          allowStatementCollapse={false}
          statementFooter={footer}
          statementKey={question.id}
          statementTitle={t("answering.workspace.statement", "題目內容")}
          statementContent={<section className={styles.statement} aria-label={t("answering.workspace.statement", "題目內容")}>{statement}</section>}
          editorPanel={
            <section className={styles.answerPanel} aria-label={t("answering.question.answerLabel")}>
              <PanelHeader title={t("answering.question.answerLabel")} />
              <div
                ref={answerScrollRef}
                onScroll={(event) => answerScrollPositions.current.set(question.id, event.currentTarget.scrollTop)}
                className={`${styles.answerContent} ${isObjective ? "" : styles.paperAnswer}`}
              >
                {isObjective && (
                  <p className={styles.responseHint}>
                    {question.questionType === "multiple_choice"
                      ? t("answering.question.selectAll", "選擇所有符合的答案")
                      : t("answering.question.selectOne", "選擇一個答案")}
                  </p>
                )}
                <div key={question.id}>{renderAnswerInput()}</div>
              </div>
            </section>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.card} data-testid={`exam-question-card-${question.id}`}>
      {group && showGroupStem && <ExamQuestionGroupStem group={group} label={groupLabel} />}

      {isObjective ? (
        <div className={styles.objectiveQuestion}>
          <span className={styles.objectiveNumber}>{displayLabel ?? index + 1}.</span>
          <div className={styles.objectiveContent}>
            {question.prompt.trim() ? (
              <MarkdownRenderer enableMath enableHighlight className={styles.objectivePrompt}>
                {question.prompt}
              </MarkdownRenderer>
            ) : null}
            {" "}<span className={styles.objectiveMeta}>
              （{questionKindLabel(question.questionType)}，{roundScore(question.score)} {t("scoreboard.status.pts")}）
            </span>
            {markButton}
          </div>
        </div>
      ) : (<>
      <div className={styles.header}>
        <span className={styles.label}>
          {displayLabel ?? index + 1}.
          <span className={styles.typeLabel}><QuestionType type={question.questionType} /></span>
        </span>
        <div className={styles.headerRight}>
          {markButton}
          <span className={styles.score}>{formatScore(question.score)} {t("scoreboard.status.pts")}</span>
        </div>
      </div>

      {question.prompt.trim() && <ExamQuestionPrompt
        content={question.prompt}
        emptyText={t("answering.question.promptEmpty")}
      />}
      </>)}

      <div className={styles.answerArea}>
        {!isObjective && <div className={styles.answerLabel}>{t("answering.question.answerLabel")}</div>}
        {renderAnswerInput()}
      </div>
    </div>
  );
});

ExamQuestionCard.displayName = "ExamQuestionCard";

export default ExamQuestionCard;
