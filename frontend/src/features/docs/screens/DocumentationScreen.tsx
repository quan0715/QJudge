import { useEffect, useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import data from "virtual:edu-docs";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { labels } from "../reader/labels";
import { Reader } from "../reader/Reader";
import { makeIndex } from "../reader/model";
const index = makeIndex(data);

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
      ? locale === "en"
        ? "/help/en/"
        : "/help/"
      : "/" + locale + pathname;
    window.location.replace("https://help.q-judge.com" + path + search + hash);
  }, [locale]);
  return null;
}

function LocalDocs() {
  const { i18n } = useTranslation();
  const { theme, setPreference } = useTheme();
  const { search, hash } = useLocation();
  const go = useNavigate();
  const slug = (useParams()["*"] || data.config.defaultDoc).replace(/\/$/, "");
  const requested =
    new URLSearchParams(search).get("lang") ||
    i18n.resolvedLanguage ||
    data.config.defaultLocale;
  const locale = data.config.locales.includes(requested)
    ? requested
    : data.config.defaultLocale;
  const view = useMemo(() => index.view(locale, slug, true), [locale, slug]);
  useEffect(() => {
    if (hash.startsWith("#/docs/")) {
      const url = new URL(hash.slice(1), location.origin);
      if (!url.searchParams.has("lang")) url.searchParams.set("lang", locale);
      void go(url.pathname + url.search + url.hash, { replace: true });
    }
  }, [hash, go, locale]);
  if (!view)
    return (
      <main>
        <h1>{labels(locale).notFound}</h1>
        <a href="/docs">{data.config.title}</a>
      </main>
    );
  return (
    <Reader
      key={locale + "/" + slug}
      view={view}
      go={(url) => void go(url)}
      embedded
      dark={theme === "g90" || theme === "g100"}
      onTheme={(dark) => setPreference(dark ? "dark" : "light")}
      onLocale={(lang) => void i18n.changeLanguage(lang)}
      brand={<BrandLockup label="QJudge Docs" size={20} />}
    />
  );
}
