import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isPresetLength, PRESET_LENGTHS } from "./examLengths";
import { WordChoices } from "@/shared/ui/kit";
import { useExamDuration } from "./useExamDuration";
import styles from "./ExamLengthChoices.module.scss";

export function LengthChoices({ label, value, custom, onPick, onCustom }: {
  label: string; value: number | null; custom: boolean;
  onPick(minutes: number): void; onCustom(): void;
}) {
  const { t } = useTranslation("contest");
  const format = useExamDuration();
  return (
    <WordChoices<number | "custom">
      label={label}
      value={custom ? "custom" : value}
      options={[
        ...PRESET_LENGTHS.map((minutes) => ({ value: minutes, label: format(minutes) })),
        { value: "custom", label: t("examWorkspace.prepare.path.custom", "自訂") },
      ]}
      onChange={(next) => next === "custom" ? onCustom() : onPick(next)}
    />
  );
}

export function PersonalLength({ value, onPick, onDraft }: {
  value: number | null; onPick(minutes: number): void; onDraft?(value: number | null): void;
}) {
  const { t } = useTranslation("contest");
  const [custom, setCustom] = useState(value !== null && !isPresetLength(value));
  const label = t("individual.minutes", "每人作答時間（分鐘）");
  return <div className={styles.group}>
    <LengthChoices label={label} value={value} custom={custom}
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
