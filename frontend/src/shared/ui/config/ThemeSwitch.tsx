import { Dropdown } from "@/shared/ui/kit";
import { Sun, Moon, Laptop } from "@popcornt/ui";
import { useTranslation } from "react-i18next";

export type ThemeValue = "light" | "dark" | "system";

export interface ThemeSwitchProps {
  /** 當前選中的主題 */
  value: ThemeValue;
  /** 主題變更時的回調 */
  onChange: (value: ThemeValue) => void;
  /** 顯示標籤 */
  showLabel?: boolean;
  /** 自訂標籤文字 */
  label?: string;
  /** 尺寸 */
  size?: "sm" | "md" | "lg";
  /** E2E 測試識別 */
  testId?: string;
}

interface ThemeItem {
  id: ThemeValue;
  label: string;
  icon: React.ReactNode;
}

export const ThemeSwitch: React.FC<ThemeSwitchProps> = ({
  value,
  onChange,
  showLabel = true,
  label,
  size = "sm",
  testId,
}) => {
  const { t } = useTranslation();

  const themeItems: ThemeItem[] = [
    { id: "light", label: t("theme.light"), icon: <Sun size={16} /> },
    { id: "dark", label: t("theme.dark"), icon: <Moon size={16} /> },
    { id: "system", label: t("theme.system"), icon: <Laptop size={16} /> },
  ];

  return (
    <div data-testid={testId} data-size={size}>
      <Dropdown
        label={label || t("theme.title")}
        hideLabel={!showLabel}
        placeholder={t("theme.select")}
        value={themeItems.find((item) => item.id === value)?.id ?? themeItems[0]?.id ?? ""}
        options={themeItems.map((item) => ({ value: item.id, label: item.label, leading: item.icon }))}
        onChange={(id) => {
          const selected = themeItems.find((item) => item.id === id);
          if (selected) onChange(selected.id);
        }}
      />
    </div>
  );
};

export default ThemeSwitch;
