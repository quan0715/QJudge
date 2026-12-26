import { useState, useEffect } from "react";
import { Reader } from "../../frontend/src/features/docs/reader/Reader";
import type { DocumentView } from "../../frontend/src/features/docs/reader/model";
import { hrefFor } from "../../frontend/src/features/docs/reader/model";

export function Standalone({
  view,
  home = false,
}: {
  view: DocumentView;
  home?: boolean;
}) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    let pref;
    try {
      pref = localStorage.getItem("docs-mode");
    } catch {
      /* Use system preference. */
    }
    setDark(
      pref
        ? pref === "dark"
        : matchMedia("(prefers-color-scheme: dark)").matches,
    );
    const { hash, search } = location;
    if (!home || !hash.startsWith("#/docs/")) return;
    const legacy = new URL(hash.slice(1), location.origin);
    const query = new URLSearchParams(search);
    legacy.searchParams.forEach((v, k) => query.set(k, v));
    const lang = query.get("lang") || view.locale;
    const locale = view.config.locales.includes(lang) ? lang : view.locale;
    let slug;
    try {
      slug = decodeURIComponent(legacy.pathname.slice(6)).replace(/\/$/, "");
    } catch {
      return;
    }
    if (!slug.split("/").every((s) => /^[\p{L}\p{N}_-]+$/u.test(s))) return;
    const target = new URL(hrefFor(view.config, locale, slug), location.origin);
    target.search = query.toString();
    target.hash = legacy.hash;
    location.replace(target);
  }, [view, home]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  return (
    <Reader
      key={view.locale + view.page.slug}
      view={view}
      dark={dark}
      onTheme={(value) => {
        setDark(value);
        try {
          localStorage.setItem("docs-mode", value ? "dark" : "light");
        } catch {
          /* This tab only. */
        }
      }}
    />
  );
}
