import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import styles from "./ExamLengthChoices.module.scss";

export const PRESET_LENGTHS = [30, 60, 90, 120, 180] as const;

/** A setting with a few short values, as a line of words; the picked one is underlined. Picking the current value does nothing. */
export function WordChoices<T extends string | number>({ label, options, value, disabled, onPick }: {
  label: string; options: readonly { value: T; label: string }[]; value: T | null; disabled?: boolean; onPick(value: T): void;
}) {
  return <div role="group" aria-label={label} className={styles.lengths}>
    {options.map((option) => <button key={option.value} type="button" className={styles.choice} disabled={disabled}
      aria-pressed={option.value === value} onClick={() => { if (option.value !== value) onPick(option.value); }}>
      {option.label}
    </button>)}
  </div>;
}

/** The same duration choices for a shared sitting and a personal time limit. */
export function LengthChoices({ label, value, custom, format, onPick, onCustom }: {
  label: string; value: number | null; custom: boolean; format(minutes: number): ReactNode;
  onPick(minutes: number): void; onCustom(): void;
}) {
  const { t } = useTranslation("contest");
  return <div role="group" aria-label={label} className={styles.lengths}>
    {PRESET_LENGTHS.map((preset) => <button key={preset} type="button" className={styles.choice}
      aria-pressed={!custom && value === preset} onClick={() => onPick(preset)}>{format(preset)}</button>)}
    <button type="button" className={styles.choice} aria-pressed={custom} onClick={onCustom}>{t("examWorkspace.prepare.path.custom", "自訂")}</button>
  </div>;
}

export function PersonalLength({ value, onPick, onDraft }: {
  value: number | null; onPick(minutes: number): void; onDraft?(value: number | null): void;
}) {
  const { t } = useTranslation("contest");
  const [custom, setCustom] = useState(value !== null && !PRESET_LENGTHS.some((preset) => preset === value));
  const label = t("individual.minutes", "每人作答時間（分鐘）");
  return <div className={styles.group}>
    <LengthChoices label={label} value={value} custom={custom}
      format={(minutes) => [
        minutes >= 60 && t("examWorkspace.prepare.path.durationHours", "{{count}} 小時", { count: Math.floor(minutes / 60) }),
        minutes % 60 > 0 && t("examWorkspace.prepare.path.durationMinutes", "{{count}} 分", { count: minutes % 60 }),
      ].filter(Boolean).join(" ")}
      onPick={(minutes) => { setCustom(false); onPick(minutes); }}
      onCustom={() => setCustom(true)} />
    {custom && <label className={styles.customLength}><input aria-label={label}
      type="number" min={1} step={1} defaultValue={value ?? ""} onChange={(event) => {
        const n = event.target.valueAsNumber;
        onDraft?.(Number.isSafeInteger(n) && n > 0 ? n : null);
      }} onBlur={(event) => {
        const n = event.target.valueAsNumber;
        if (Number.isSafeInteger(n) && n > 0 && n !== value) onPick(n);
        else if (!onDraft) event.target.value = String(value ?? "");
      }} /> <span>{t("individual.unit", "分鐘")}</span></label>}
  </div>;
}
