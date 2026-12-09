import { useState } from "react";
import { useTranslation } from "react-i18next";
import styles from "./QuestionWorkbench.module.scss";

export interface QuestionScoreInputProps {
  id: string;
  value: number | string;
  /** Coding problems take whole points only. */
  integerOnly?: boolean;
  invalid?: boolean;
  invalidText?: string;
  /** Called on every keystroke (paper drafts). */
  onChange?(value: string): void;
  /** Called on blur with a valid, changed value (coding problems); the value shows until it settles. */
  onCommit?(value: number): void | Promise<unknown>;
}

export function QuestionScoreInput({
  id,
  value,
  integerOnly = false,
  invalid,
  invalidText,
  onChange,
  onCommit,
}: QuestionScoreInputProps) {
  const { t } = useTranslation("contest");
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState<number | null>(null);

  const commit = () => {
    if (!onCommit || draft === null) return;
    const next = Number(draft);
    const valid = integerOnly ? Number.isInteger(next) && next > 0 : next > 0;
    setDraft(null);
    if (!valid || next === Number(value)) return;
    setSaving(next);
    void Promise.resolve(onCommit(next))
      .catch(() => {})
      .finally(() => setSaving(null));
  };

  return (
    <div className={styles.scoreCluster}>
      <div className={styles.scoreControl}>
        <label htmlFor={id} className={styles.scoreLabel}>
          {t("workbench.edit.score", "配分")}
        </label>
        <input
          id={id}
          type="number"
          min={integerOnly ? 1 : 0}
          step={integerOnly ? 1 : "any"}
          className={styles.scoreInput}
          value={draft ?? saving ?? value}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            if (onCommit) setDraft(event.target.value);
            onChange?.(event.target.value);
          }}
          onBlur={commit}
        />
        <span className={styles.scoreUnit}>{t("workbench.edit.scoreUnit", "分")}</span>
      </div>
      {invalid && invalidText && <span className={styles.inlineError}>{invalidText}</span>}
    </div>
  );
}
