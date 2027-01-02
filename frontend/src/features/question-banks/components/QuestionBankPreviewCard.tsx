import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import React from "react";
import { Tag } from "@/shared/ui/kit";
import { Download, CalendarIcon } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import { AcrBadge } from "@/shared/ui/tag";
import { getQuestionVisualFromBankQuestion, type QuestionVisualTone } from "@/shared/ui/questionVisual";
import {
  buildQuestionPreviewMeta,
  formatDownloadCount,
  getQuestionDisplayTitle,
  resolveExamQuestionType,
} from "@/features/question-banks/components/questionBankProblemManagement.utils";
import styles from "./QuestionBankPreviewCard.module.scss";

const DIFFICULTY_LABEL_KEY = {
  easy: "difficulty.easy",
  medium: "difficulty.medium",
  hard: "difficulty.hard",
} as const;

const ICON_TONE_CLASS: Partial<Record<QuestionVisualTone, string>> = {
  coding: styles.iconToneCoding,
  single_choice: styles.iconToneSingleChoice,
  multiple_choice: styles.iconToneMultipleChoice,
  true_false: styles.iconToneTrueFalse,
  short_answer: styles.iconToneShortAnswer,
  essay: styles.iconToneEssay,
};

interface QuestionBankPreviewCardProps {
  question: BankQuestion;
  bank: QuestionBank;
  onClick?: () => void;
  selected?: boolean;
  showSelection?: boolean;
  iconVariant?: "colored" | "neutral";
  showBankMeta?: boolean;
  className?: string;
}

export const QuestionBankPreviewCard: React.FC<QuestionBankPreviewCardProps> = ({
  question,
  bank,
  onClick,
  selected = false,
  showSelection = false,
  iconVariant = "colored",
  showBankMeta = false,
  className,
}) => {
  const { t } = useTranslation("common");
  const questionKindLabel = useQuestionTypeLabel();
  const meta = buildQuestionPreviewMeta(question, bank);
  const { Icon, tone } = getQuestionVisualFromBankQuestion(
    question,
    iconVariant === "neutral" ? "none" : "colored"
  );
  const displayTitle = getQuestionDisplayTitle(question);
  const visibleTags = meta.tags.slice(0, 2);
  const difficulty = (meta.difficulty || "medium").toLowerCase() as keyof typeof DIFFICULTY_LABEL_KEY;
  const difficultyKey = DIFFICULTY_LABEL_KEY[difficulty] || DIFFICULTY_LABEL_KEY.medium;
  const questionTypeLabel =
    question.questionType === "exam"
      ? questionKindLabel(resolveExamQuestionType(question))
      : questionKindLabel("coding");

  const iconClass = iconVariant === "colored" && tone ? ICON_TONE_CLASS[tone] : undefined;

  return (
    <article
      className={[
        styles.card,
        selected ? styles.cardSelected : "",
        className || "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.cardBody}>
        <div className={styles.topRow}>
          <div className={styles.typeInfo}>
            <span className={[styles.icon, iconClass || ""].filter(Boolean).join(" ")}>
              <Icon size={20} />
            </span>
            <span className={styles.typeLabel}>{questionTypeLabel}</span>
          </div>
        </div>

        <h4 className={styles.title} title={displayTitle}>
          {onClick ? (
            <button
              type="button"
              className={styles.open}
              onClick={onClick}
              aria-pressed={showSelection ? selected : undefined}
            >
              {displayTitle}
            </button>
          ) : displayTitle}
        </h4>

        <div className={styles.bottomRow}>
          <div className={styles.badges}>
            {question.questionType !== "exam" && (
              <Tag>
                {t(difficultyKey, difficulty)}
              </Tag>
            )}
            {visibleTags.map((tag) => (
              <Tag key={tag} title={tag}>
                {tag}
              </Tag>
            ))}
          </div>

          <div className={styles.meta}>
            {meta.passRate != null && (
              <AcrBadge value={meta.passRate} label={t("questionBank.passRate", "通過率")} />
            )}
            {question.contestUsages && question.contestUsages.length > 0 && (
              <span
                className={styles.contestUsage}
                title={question.contestUsages.map((u) => u.contestName).join(", ")}
              >
                <CalendarIcon size={12} />
                {t("questionBank.usedInContests", "{{count}} 場考試", {
                  count: question.contestUsages.length,
                })}
              </span>
            )}
            {meta.downloadCount > 0 && (
              <span className={styles.download}>
                <Download size={12} />
                {formatDownloadCount(meta.downloadCount)}
              </span>
            )}
          </div>
        </div>

        {showBankMeta ? (
          <p className={styles.bankMeta} title={bank.name}>
            {t("questionBank.bankLabel", "題庫")}: {bank.name}
          </p>
        ) : null}
      </div>
    </article>
  );
};

export default QuestionBankPreviewCard;
