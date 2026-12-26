export type Configuration = {
  title: string;
  defaultLocale: string;
  fallbackLocale: string;
  defaultDoc: string;
  locales: string[];
  siteUrl: string;
  basePath?: string;
  brand?: { logo?: string; homeHref?: string };
  feedback?: boolean;
  navigation: {
    title: string;
    labels?: Record<string, string>;
    items: string[];
  }[];
  quickLinks?: {
    id: string;
    title: Record<string, string>;
    description: Record<string, string>;
    items: string[];
  }[];
};
export type Article = {
  slug: string;
  title: string;
  contentLocale: string;
  body: string;
  description?: string;
  lastUpdated?: string;
};
export type Snapshot = { config: Configuration; pages: Article[] };
export type Entry = Pick<Article, "slug" | "title"> & { text?: string };
export type DocumentView = {
  config: Configuration;
  page: Article;
  locale: string;
  entries: Entry[];
  languages: string[];
};
export const hrefFor = (
  config: Configuration,
  locale: string,
  slug: string,
  embedded = false,
) => {
  const path =
    (config.basePath || "/docs") +
    "/" +
    slug.split("/").map(encodeURIComponent).join("/");
  return embedded
    ? path + "?lang=" + encodeURIComponent(locale)
    : "/" + locale + path + "/";
};
export function makeIndex({ config, pages }: Snapshot) {
  const articles = new Map(
    pages.map((p) => [p.contentLocale + "/" + p.slug, p]),
  );
  const slugs = [...new Set(pages.map((p) => p.slug))];
  const lookup = (locale: string, slug: string) =>
    config.locales.includes(locale)
      ? (articles.get(locale + "/" + slug) ??
        articles.get(config.fallbackLocale + "/" + slug))
      : undefined;
  const all = (locale: string) =>
    slugs.flatMap((slug) => lookup(locale, slug) ?? []);
  function view(
    locale: string,
    slug: string,
    search = false,
  ): DocumentView | undefined {
    const page = lookup(locale, slug);
    if (!page) return;
    const entries = all(locale).map((p) => ({
      title: p.title,
      slug: p.slug,
      ...(search ? { text: p.body } : {}),
    }));
    return {
      config,
      locale,
      page,
      entries,
      languages: config.locales.filter((lang) => lookup(lang, slug)),
    };
  }
  return {
    config,
    pages: () => pages,
    all,
    view,
    routes: () =>
      config.locales.flatMap((locale) =>
        all(locale).map((p) => hrefFor(config, locale, p.slug)),
      ),
  };
}

export function articleLink(
  href: string,
  view: DocumentView,
  embedded: boolean,
) {
  const { config, locale, page } = view;
  const base = config.basePath || "/docs";
  const legacy = href.startsWith("#/docs/") || href.startsWith(base + "/");
  if (!legacy && !/^(?![a-z]+:|\/)[^?#]+\.md(?:[?#]|$)/i.test(href))
    return href;
  if (href.startsWith(base + "/images/")) return href;
  const root = "https://docs.invalid";
  const url = new URL(
    href.startsWith("#/") ? href.slice(1) : href,
    root + base + "/" + page.slug,
  );
  if (url.origin !== root || !url.pathname.startsWith(base + "/")) return href;
  let slug;
  try {
    slug = decodeURIComponent(url.pathname.slice(base.length + 1)).replace(
      /(?:\.md|\/)$/,
      "",
    );
  } catch {
    return href;
  }
  const lang = url.searchParams.get("lang") || locale;
  if (!config.locales.includes(lang)) return href;
  const target = new URL(hrefFor(config, lang, slug, embedded), root);
  url.searchParams.forEach((value, key) => {
    if (key !== "lang") target.searchParams.set(key, value);
  });
  return target.pathname + target.search + url.hash;
}

export function rankEntries(entries: Entry[], query: string) {
  const normalize = (value: string) =>
    value.normalize("NFKC").toLocaleLowerCase().trim();
  const term = normalize(query);
  if (!term) return entries;
  const exact: Entry[] = [],
    partial: Entry[] = [],
    content: Entry[] = [];
  for (const entry of entries) {
    const terms = [normalize(entry.slug), normalize(entry.title)];
    if (terms.includes(term)) exact.push(entry);
    else if (terms.some((value) => value.includes(term))) partial.push(entry);
    else if (entry.text && normalize(entry.text).includes(term))
      content.push(entry);
  }
  return [...exact, ...partial, ...content];
}
