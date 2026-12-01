import { Asleep, Light } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { IconModeSwitcher } from "@/shared/ui/navigation/IconModeSwitcher";
import { TextModeSwitcher } from "@/shared/ui/navigation/TextModeSwitcher";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import styles from "./ExamPrecheck.module.scss";

const languageOptions = SUPPORTED_LANGUAGES.map(({ id, label, shortLabel }) => ({ value: id, label, shortLabel }));

export function ExamPreferences() {
  const { t } = useTranslation("common");
  const { theme, setPreference } = useTheme();
  const { contentLanguage, setContentLanguage } = useContentLanguage();
  return (
    <>
      <TextModeSwitcher value={contentLanguage} options={languageOptions}
        onChange={setContentLanguage} ariaLabel={t("common:language.title")} />
      <IconModeSwitcher<"light" | "dark">
        value={theme === "g100" || theme === "g90" ? "dark" : "light"}
        options={[
          { value: "light", label: t("common:theme.light"), icon: Light },
          { value: "dark", label: t("common:theme.dark"), icon: Asleep },
        ]}
        onChange={setPreference} ariaLabel={t("common:theme.title")} />
    </>
  );
}

export function ExamStepTitle({ title }: { title: string }) {
  return (
    <h1 key={title} className={styles.reveal} aria-label={title}>
      {Array.from(title).map((letter, i) => (
        <span key={i} aria-hidden="true" style={{ animationDelay: `${Math.min(i, 24) * 24}ms` }}>{letter}</span>
      ))}
    </h1>
  );
}
