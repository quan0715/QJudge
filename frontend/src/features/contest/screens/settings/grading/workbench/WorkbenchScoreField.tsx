import { useState } from "react";
import { Add, Subtract } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Button as KitButton } from "@/shared/ui/kit";
import { roundScore } from "@/shared/utils/scoreFormat";
import { compactScore } from "./workbenchStatsModel";
import styles from "./GradingWorkbench.module.scss";

interface WorkbenchScoreFieldProps {
  label: string;
  max: number;
  /** 0.5 for subjective questions, 1 for objective ones. */
  step: number;
  value: number | null;
  /** The AI's score for this answer; null hides the restore action. */
  aiValue: number | null;
  disabled?: boolean;
  onChange(value: number): void;
}

export function WorkbenchScoreField({ label, max, step, value, aiValue, disabled, onChange }: WorkbenchScoreFieldProps) {
  const { t } = useTranslation("contest");
  const [text, setText] = useState(value === null ? "" : compactScore(value));
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(value === null ? "" : compactScore(value));
  }
  const emit = (next: number) => onChange(Math.min(max, Math.max(0, roundScore(next))));
  return (
    <div className={styles.scoreField}>
      <div className={styles.scoreStepper}>
        <button
          type="button"
          className={styles.stepperBtn}
          aria-label={t("workbench.decrease", "{{label}} 減 {{step}} 分", { label, step })}
          disabled={disabled}
          onClick={() => emit((value ?? 0) - step)}
        >
          <Subtract size={14} aria-hidden="true" />
        </button>
        <input
          id={`score-${label}-${max}`}
          type="text"
          className={styles.scoreTextInput}
          aria-label={label}
          inputMode="decimal"
          placeholder="—"
          value={text}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => setText(value === null ? "" : compactScore(value))}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number(event.target.value);
            if (event.target.value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= max) {
              onChange(roundScore(parsed));
            }
          }}
        />
        <button
          type="button"
          className={styles.stepperBtn}
          aria-label={t("workbench.increase", "{{label}} 加 {{step}} 分", { label, step })}
          disabled={disabled}
          onClick={() => emit((value ?? 0) + step)}
        >
          <Add size={14} aria-hidden="true" />
        </button>
      </div>
      <span className={styles.scoreMax}>/ {compactScore(max)}</span>
      {aiValue !== null && value !== aiValue && (
        <KitButton kind="ghost" size="sm" disabled={disabled} onClick={() => onChange(aiValue)}>
          {t("workbench.restoreAi", "還原 AI 的 {{score}} 分", { score: compactScore(aiValue) })}
        </KitButton>
      )}
    </div>
  );
}
