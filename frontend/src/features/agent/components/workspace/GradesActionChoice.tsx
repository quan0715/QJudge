import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { ExistingGradesAction } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { RadioGroup } from "@/shared/ui/kit";

interface GradesActionChoiceProps {
  /** What the server allows for this change. */
  options: readonly ExistingGradesAction[];
  value: ExistingGradesAction | null;
  /** How many answers of this question there are; undefined until known. */
  answerCounts?: { total: number; graded: number };
  disabled: boolean;
  onChange(action: ExistingGradesAction): void;
}

/** What happens to existing grades. Nothing is chosen in advance: the agent's own choice does not count. */
export function GradesActionChoice({ options, value, answerCounts, disabled, onChange }: GradesActionChoiceProps) {
  const { t } = useTranslation("agent");
  const name = useId();
  const description =
    answerCounts &&
    (options.includes("regrade")
      ? t("review.answerCount", { number: answerCounts.total })
      : t("review.gradedCount", { number: answerCounts.graded }));
  return (
    <RadioGroup
      name={name}
      label={t("review.grades")}
      description={description}
      disabled={disabled}
      value={value}
      onChange={onChange}
      options={options.map((action) => ({ value: action, label: t(`review.gradesAction.${action}`) }))}
    />
  );
}
