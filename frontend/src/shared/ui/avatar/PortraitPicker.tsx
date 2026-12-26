import { Avatar, VisualPicker, avatarCharacters } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { avatarPreset } from "./avatarPreset";
import styles from "./PortraitPicker.module.scss";

const first: (typeof avatarCharacters)[number][] = ["sprout", "lunar", "dog", "whale", "pudding"];
const portraits = [
  ...first,
  ...avatarCharacters.filter((key) => !first.includes(key)),
];

interface PortraitPickerProps {
  label: string;
  value: string | null;
  disabled?: boolean;
  onChange: (url: string) => void;
  onClear?: () => void;
}

export function PortraitPicker({ label, value, disabled, onChange, onClear }: PortraitPickerProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const selected = avatarPreset(value);
  return (
    <div data-product="edu" data-theme={theme === "g100" || theme === "g90" ? "dark" : "light"}>
      <div className={styles.heading}>
        {label}
        {selected && onClear && (
          <button type="button" disabled={disabled} onClick={onClear}>
            {t("button.clear", "清除")}
          </button>
        )}
      </div>
      <VisualPicker
        label={label}
        shape="circle"
        value={selected ?? null}
        disabled={disabled}
        onChange={key => onChange(new URL(`/avatars/${key}.svg`, window.location.origin).href)}
        options={portraits.map(key => {
          const name = t("auth.onboarding." + key, key);
          return { value: key, label: name, preview: <Avatar name={name} character={key} decorative /> };
        })}
      />
    </div>
  );
}
