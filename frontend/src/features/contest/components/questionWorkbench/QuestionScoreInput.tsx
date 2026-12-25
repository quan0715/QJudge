import { NumberInput } from "@popcornt/ui";
import { useRef, useState } from "react";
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
  const focused = useRef(false);
  const [draft, setDraft] = useState<number | null | undefined>();
  const [saving, setSaving] = useState<number | null>(null);
  const score = value === "" ? null : Number(value);
  const label = t("workbench.edit.score", "配分");
  const commit = (next: number | null) => {
    setDraft(undefined);
    if (!onCommit || next === null || next <= 0 || next === score || (integerOnly && !Number.isInteger(next))) return;
    setSaving(next);
    void Promise.resolve(onCommit(next))
      .catch(() => {})
      .finally(() => setSaving(current => current === next ? null : current));
  };

  return (
    <div className={styles.scoreCluster}>
      <div className={styles.scoreControl}>
        <span className={styles.scoreLabel}>{label}</span>
        <NumberInput
          id={id}
          label={label}
          hideLabel
          size="sm"
          precision={10}
          step={1}
          unit={t("workbench.edit.scoreUnit", "分")}
          className={styles.scoreInput}
          value={draft !== undefined ? draft : saving ?? score}
          error={invalid ? invalidText || label : undefined}
          onFocus={() => { focused.current = true; }}
          onChange={(next) => {
            onChange?.(next === null ? "" : String(next));
            if (!onCommit) return;
            // Step buttons can change the value without ever focusing the textbox.
            if (focused.current) setDraft(next);
            else commit(next);
          }}
          onBlur={(_, next) => {
            focused.current = false;
            commit(next);
          }}
        />
      </div>
    </div>
  );
}
