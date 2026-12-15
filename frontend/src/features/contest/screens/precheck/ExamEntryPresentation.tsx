import { LanguageSwitch, ThemeSwitch } from "@popcornt/ui"
import "@popcornt/ui/tokens.css"
import "@popcornt/ui/themes/edu.css"
import "@popcornt/ui/styles.css"
import type { ReactNode } from "react"
import { useId, useState, type CSSProperties } from "react"
import { Asleep, SettingsAdjust, Sun } from "@carbon/icons-react"
import { Button, ContentSwitcher, Dropdown, Stack, Switch } from "@carbon/react"
import { useTranslation } from "react-i18next"
import { Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit"
import { useTheme } from "@/shared/ui/theme/ThemeContext"
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext"
import { SUPPORTED_LANGUAGES } from "@/i18n/languages"
import styles from "./ExamPrecheck.module.scss"
import "./ExamPreferences.scss"

const themes = ["light", "dark"] as const
const themeIcons = { light: Sun, dark: Asleep }

function ThemePicker() {
  const id = useId()
  const { t } = useTranslation("common")
  const { theme, preference, setPreference: setTheme } = useTheme()
  const selectedTheme =
    theme === "g100" || theme === "g90" ? "dark" : "light"
  return (
    <div className="theme-picker">
      <span id={id} className="theme-picker__label">
        {t("theme.title")}
      </span>
      <ContentSwitcher
        className="theme-picker__switcher"
        size="md"
        aria-labelledby={id}
        selectedIndex={themes.findIndex((choice) => choice === selectedTheme)}
        onChange={({ index }) => {
          const selection = index === undefined ? undefined : themes[index]
          if (selection) setTheme(selection)
        }}
      >
        {themes.map((value) => {
          const Icon = themeIcons[value]
          return (
            <Switch
              key={value}
              className="theme-picker__segment"
              name={value}
              onClick={() => {
                // Carbon skips onChange for the active segment. Here it can still
                // be an explicit choice replacing a stored system preference.
                if (preference === "system" && value === selectedTheme)
                  setTheme(value)
              }}
            >
              <span className="theme-picker__segment-content">
                <Icon aria-hidden="true" size={16} data-theme-icon={value} />
                <span className="theme-picker__segment-label">
                  {t("theme." + value)}
                </span>
              </span>
            </Switch>
          )
        })}
      </ContentSwitcher>
    </div>
  )
}

const flags = { "zh-TW": "🇹🇼", en: "🇺🇸", ja: "🇯🇵", ko: "🇰🇷" }
const languages = [...SUPPORTED_LANGUAGES]
function option(item: (typeof languages)[number]) {
  return <span><span aria-hidden="true">{flags[item.id]} </span><span lang={item.id}>{item.label}</span></span>
}

export function ExamEntry({ children }: { children: ReactNode }) {
  const { theme } = useTheme()
  return <main className={styles.entry} data-pt-root="" data-product="edu" data-theme={theme === "g100" || theme === "g90" ? "dark" : "light"}>{children}</main>
}

export function EntryPreferences() {
  const { t } = useTranslation("common")
  const { preference, setPreference } = useTheme()
  const { contentLanguage, setContentLanguage } = useContentLanguage()
  return <>
    <LanguageSwitch size="lg" label={t("language.title")} options={languages.map(({ id, label }) => ({ value: id, label }))}
      value={contentLanguage} onChange={setContentLanguage} />
    <ThemeSwitch size="lg" label={t("theme.title")} modes={["light", "dark", "system"]} modeLabels={{ light: t("theme.switchToDark"), dark: t("theme.system"), system: t("theme.switchToLight") }}
      value={preference} onChange={setPreference} />
  </>
}

export function ExamPreferences() {
  const { t, i18n } = useTranslation("contest")
  const { contentLanguage, setContentLanguage } = useContentLanguage()
  const [open, setOpen] = useState(false)
  const id = useId()
  const selected = languages.find(item => item.id === (i18n.resolvedLanguage || i18n.language)) ?? languages.find(item => item.id === contentLanguage)
  const label = t("common:language.title")
  const language = <Dropdown id={id} titleText={label} label={label}
    items={languages} selectedItem={selected} itemToString={item => item?.label ?? ""}
    itemToElement={option} renderSelectedItem={option}
    translateWithId={key => t(key === "open.menu" ? "precheck.display.open" : "precheck.display.close")}
    onChange={({selectedItem}) => { if (selectedItem) setContentLanguage(selectedItem.id) }} />
  const title = t("precheck.display.settings")
  return <>
    <Button kind="ghost" size="lg" hasIconOnly renderIcon={SettingsAdjust} iconDescription={title}
      aria-label={title} onClick={() => setOpen(true)} />
    <Dialog open={open} size="sm" onClose={() => setOpen(false)}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("common:button.close")} />
      </DialogBar>
      <DialogBody><Stack gap={5}>{language}<ThemePicker /></Stack></DialogBody>
    </Dialog>
  </>
}

export function ExamStepTitle({ title }: { title: string }) {
  return (
    <h1 key={title} className={styles.reveal} aria-label={title}>
      {Array.from(title).map((letter, i) => (
        <span key={i} aria-hidden="true" style={{ "--reveal-delay": `${Math.min(i, 24) * 24}ms` } as CSSProperties}>{letter}</span>
      ))}
    </h1>
  );
}
