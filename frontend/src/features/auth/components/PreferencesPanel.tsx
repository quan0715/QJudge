import { Laptop, Moon, SegmentedChoice, Select, Sun } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { FormSection, ActionRow } from "@/shared/ui/kit";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import type { ThemePreference } from "@/core/entities/auth.entity";

export function PreferencesPanel() {
  const { t } = useTranslation();
  const { themePreference, updateTheme, language, updateLanguage } = useUserPreferences();
  const themeLabel = t("preferences.theme", "主題");
  const languageLabel = t("preferences.language", "語言");

  return (
    <FormSection title={t("preferences.interface", "介面顯示")}>
      <ActionRow label={themeLabel}>
        <SegmentedChoice<ThemePreference>
          label={themeLabel}
          value={themePreference}
          onChange={updateTheme}
          options={[
            { value: "light", label: t("theme.light"), icon: <Sun size={16} /> },
            { value: "dark", label: t("theme.dark"), icon: <Moon size={16} /> },
            { value: "system", label: t("theme.system"), icon: <Laptop size={16} /> },
          ]}
        />
      </ActionRow>
      <ActionRow label={languageLabel}>
        {({ labelledBy }) => (
          <Select
            label={languageLabel}
            hideLabel
            aria-labelledby={labelledBy}
            value={language}
            options={SUPPORTED_LANGUAGES.map(({ id, label }) => ({ value: id, label }))}
            onChange={updateLanguage}
            data-testid="settings-language-dropdown"
          />
        )}
      </ActionRow>
    </FormSection>
  );
}

export default PreferencesPanel;
