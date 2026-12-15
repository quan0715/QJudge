import { SubjectIcon, VisualPicker, subjectIconNames } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { resolveEntityIcon, type EntityIconKey } from "./entityIcons";

export interface EntityIconPickerProps {
  label: string;
  name: string;
  value: string | null | undefined;
  disabled?: boolean;
  onChange: (icon: EntityIconKey) => void;
}

export function EntityIconPicker({ label, name, value, disabled, onChange }: EntityIconPickerProps) {
  const { t } = useTranslation("common");
  const { theme } = useTheme();
  return (
    <div data-product="edu" data-theme={theme === "g100" || theme === "g90" ? "dark" : "light"}>
      <VisualPicker<EntityIconKey>
        label={label}
        shape="square"
        value={resolveEntityIcon(value, name)}
        disabled={disabled}
        onChange={onChange}
        options={subjectIconNames.map(key => ({
          value: key,
          label: t(`entityIcon.${key}`),
          preview: <SubjectIcon name={key} size={24} />,
        }))}
      />
    </div>
  );
}

export default EntityIconPicker;
