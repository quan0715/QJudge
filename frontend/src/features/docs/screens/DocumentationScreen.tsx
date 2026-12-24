import { useEffect } from "react";
import { DocsApplication } from "@popcornt/mimi/react-router";
import "@popcornt/mimi/layout.css";
import { useTranslation } from "react-i18next";
import data from "virtual:mimi/docs";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { useTheme } from "@/shared/ui/theme/ThemeContext";

export default function DocumentationScreen() {
  if (["edu.q-judge.com", "q-judge.com"].includes(window.location.hostname)) {
    return <ManagedHelp />;
  }
  return <LocalDocs />;
}

function ManagedHelp() {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || "zh-TW";
  const locale = ["en", "ja", "ko"].includes(lang) ? lang : "zh-TW";
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const path = /^\/docs\/?$/.test(pathname)
      ? (locale === "en" ? "/help/en/" : "/help/")
      : "/" + locale + pathname;
    window.location.replace("https://help.q-judge.com" + path + search + hash);
  }, [locale]);
  return null;
}

function LocalDocs() {
  const { i18n } = useTranslation();
  const { preference, setPreference } = useTheme();
  return (
    <DocsApplication
      data={data}
      locale={i18n.resolvedLanguage}
      themePreference={preference}
      onThemeChange={setPreference}
      onLocaleChange={(language) => { void i18n.changeLanguage(language); }}
      headerBrand={<BrandLockup label="QJudge Docs" size={20} />}
    />
  );
}
