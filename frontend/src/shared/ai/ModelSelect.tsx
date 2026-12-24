import { Dropdown } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import styles from "./ModelSelect.module.scss";

function normalizeModelLabel(label: string | undefined, fallback: string): string {
  return label?.trim() || fallback;
}

export interface ModelSelectOption {
  id: string;
  label: string;
}

interface ModelSelectProps {
  models: readonly ModelSelectOption[];
  selectedModelId: string | null;
  onChange: (modelId: string) => void;
  disabled?: boolean;
  /** Small grey dot shown left of the trigger (e.g. when a stream is active). */
  showStreamDot?: boolean;
  /** Extra class on the outer wrapper for layout tweaks (e.g. RWD in composer). */
  className?: string;
}

export function ModelSelect({
  models,
  selectedModelId,
  onChange,
  disabled = false,
  showStreamDot = false,
  className,
}: ModelSelectProps) {
  const { t } = useTranslation("chatbot");
  const selectedModel = models.find((model) => model.id === selectedModelId) ?? models[0] ?? null;
  return (
    <div className={[styles.modelSelectWrap, className].filter(Boolean).join(" ")}>
      {showStreamDot && <span className={styles.streamDot} aria-hidden />}
      <Dropdown
        label={t("ui.modelLabel", "選擇模型")}
        hideLabel
        placeholder={t("ui.modelUnavailable", "無可用模型")}
        options={models.map(({ id, label }) => ({ value: id, label: normalizeModelLabel(label, id) }))}
        value={selectedModel?.id ?? ""}
        onChange={onChange}
        disabled={disabled || models.length === 0}
        className={styles.control}
      />
    </div>
  );
}
