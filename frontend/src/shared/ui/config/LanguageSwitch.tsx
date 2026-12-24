import { Dropdown } from "@/shared/ui/kit";
import { Translate } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import {
  SUPPORTED_LANGUAGES,
  type SupportedLanguageOption,
} from "@/i18n/languages";

export interface LanguageSwitchProps {
  /** 當前選中的語言 */
  value: string;
  /** 語言變更時的回調 */
  onChange: (value: string) => void;
  /** 可用語言列表（預設為平台支援語言） */
  languages?: ReadonlyArray<SupportedLanguageOption>;
  /** 顯示標籤 */
  showLabel?: boolean;
  /** 自訂標籤文字 */
  label?: string;
  /** 尺寸 */
  size?: "sm" | "md" | "lg";
  /** E2E 測試識別 */
  testId?: string;
}

export const LanguageSwitch: React.FC<LanguageSwitchProps> = ({
  value,
  onChange,
  languages = SUPPORTED_LANGUAGES,
  showLabel = true,
  label,
  size = "sm",
  testId,
}) => {
  const { t } = useTranslation();

  return (
    <div data-testid={testId} data-size={size}>
      <Dropdown
        label={label || t("language.title")}
        hideLabel={!showLabel}
        placeholder={t("language.select")}
        value={languages.find((item) => item.id === value)?.id ?? languages[0]?.id ?? ""}
        options={languages.map((item) => ({ value: item.id, label: item.label, leading: <Translate size={16} /> }))}
        onChange={(id) => {
          const selected = languages.find((item) => item.id === id);
          if (selected) onChange(selected.id);
        }}
      />
    </div>
  );
};

export default LanguageSwitch;
