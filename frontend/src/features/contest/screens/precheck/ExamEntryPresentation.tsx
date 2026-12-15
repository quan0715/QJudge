import { BrandLockup } from "@/shared/brand/BrandLockup"
import { LanguageSwitch, ThemeSwitch } from "@popcornt/ui"
import "@popcornt/ui/tokens.css"
import "@popcornt/ui/themes/edu.css"
import "@popcornt/ui/styles.css"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useTheme } from "@/shared/ui/theme/ThemeContext"
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext"
import { SUPPORTED_LANGUAGES } from "@/i18n/languages"
import styles from "./ExamPrecheck.module.scss"
const languages = [...SUPPORTED_LANGUAGES]

function useEntryTheme() {
  const { theme, setPreference } = useTheme()
  const mode = theme === "g100" || theme === "g90" ? "dark" : "light"
  return { mode, setPreference } as const
}

export function ExamEntry({ children }: { children: ReactNode }) {
  const { mode } = useEntryTheme()
  return <main className={styles.entry} data-pt-root="" data-product="edu" data-theme={mode}>{children}</main>
}

export function EntryAttribution() {
  const { t } = useTranslation("contest")
  return <span className={styles.attribution}>{t("precheck.technicalSupport")}<BrandLockup size={16} /></span>
}

export function EntryPreferences() {
  const { t } = useTranslation("common")
  const { mode, setPreference } = useEntryTheme()
  const { contentLanguage, setContentLanguage } = useContentLanguage()
  return <>
    <LanguageSwitch size="lg" label={t("language.title")} options={languages.map(({ id, label }) => ({ value: id, label }))}
      value={contentLanguage} onChange={setContentLanguage} />
    <ThemeSwitch size="lg" label={mode === "dark" ? t("theme.switchToLight") : t("theme.switchToDark")}
      value={mode} onChange={setPreference} />
  </>
}
