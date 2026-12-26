import {
  memo,
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  CommandPalette,
  IconButton,
  Search,
  Select,
  Moon,
  Sun,
  MenuIcon,
  Close,
  ArrowLeft,
  ArrowRight,
  Button,
  CopyButton,
  Notification,
} from "@popcornt/ui";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import katex from "rehype-katex";
import highlight from "rehype-highlight";
import slug from "rehype-slug";
import "katex/dist/katex.min.css";
import {
  articleLink,
  hrefFor,
  rankEntries,
  type DocumentView,
  type Entry,
} from "./model";
import "./reader.css";

import { names, labels } from "./labels";
type Props = {
  view: DocumentView;
  embedded?: boolean;
  dark: boolean;
  onTheme: (dark: boolean) => void;
  brand?: ReactNode;
  onLocale?: (locale: string) => void;
  go?: (url: string) => void;
};
function Diagram({ source }: { source: string }) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const el = node.current;
    void import("mermaid")
      .then(async ({ default: mermaid }) => {
        if (!live || !el) return;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
        const { svg } = await mermaid.render(
          "qj" + crypto.randomUUID(),
          source,
        );
        if (live) el.innerHTML = svg;
      })
      .catch(() => {
        /* keep the source when a diagram cannot render */
      });
    return () => {
      live = false;
    };
  }, [source]);
  return (
    <div ref={node}>
      <pre>{source}</pre>
    </div>
  );
}
// Preserve plain text when syntax highlighting splits a code block into nested spans.
function textContent(node?: {
  value?: string;
  children?: readonly unknown[];
}): string {
  if (!node) return "";
  return (
    node.value ??
    node.children
      ?.map((child) => textContent(child as Parameters<typeof textContent>[0]))
      .join("") ??
    ""
  );
}
const ArticleBody = memo(function ArticleBody({
  view,
  embedded,
}: {
  view: DocumentView;
  embedded: boolean;
}) {
  const { page, locale } = view;
  const l = labels(locale);
  return (
    <Markdown
      remarkPlugins={[gfm, math]}
      rehypePlugins={[slug, katex, [highlight, { ignoreMissing: true }]]}
      components={{
        a: ({ href = "", children }) => (
          <a href={articleLink(href, view, embedded)}>{children}</a>
        ),
        pre: ({ node, children }) => {
          const code = node?.children[0];
          if (
            code?.type === "element" &&
            String(code.properties.className).includes("language-mermaid") &&
            code.children[0]?.type === "text"
          )
            return <Diagram source={code.children[0].value} />;
          return (
            <div className="qr-code">
              <pre>{children}</pre>
              <CopyButton
                label={l.copy}
                copiedLabel={l.copied}
                value={textContent(node)}
              />
            </div>
          );
        },
      }}
    >
      {page.body}
    </Markdown>
  );
});
export function Reader({
  view,
  embedded = false,
  dark,
  onTheme,
  brand,
  onLocale,
  go,
}: Props) {
  const { page, config, entries, locale, languages } = view;
  const l = labels(locale);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState(false);
  const [index, setIndex] = useState<Entry[]>(entries);
  const [outline, setOutline] = useState<{ id: string; text: string }[]>([]);
  const [rated, rate] = useState(false);
  const article = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    setOutline(
      Array.from(node.querySelectorAll("h2[id],h3[id]"), (e) => ({
        id: e.id,
        text: e.textContent || "",
      })),
    );
  }, []);
  const href = (slug: string, lang = locale) =>
    hrefFor(config, lang, slug, embedded);
  const navigate = go || ((url: string) => location.assign(url));
  const titles = new Map(entries.map((e) => [e.slug, e.title]));
  const neighbors = config.navigation
    .flatMap((s) => s.items)
    .filter((s) => titles.has(s));
  const pos = neighbors.indexOf(page.slug);
  const canonical =
    config.siteUrl.replace(/\/$/, "") +
    hrefFor(config, page.contentLocale, page.slug);
  useEffect(() => {
    if (location.hash) {
      try {
        document
          .getElementById(decodeURIComponent(location.hash.slice(1)))
          ?.scrollIntoView();
      } catch {
        /* ignore malformed fragments */
      }
    } else if (embedded) window.scrollTo(0, 0);
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === "Escape") setMenu(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, embedded]);
  useEffect(() => {
    if (!search || embedded || index !== entries) return;
    const controller = new AbortController();
    fetch("/search-index." + locale + ".json", { signal: controller.signal })
      .then((r) => r.json())
      .then((items) => {
        if (Array.isArray(items) && !controller.signal.aborted) setIndex(items);
      })
      .catch(() => {
        /* title search is always available */
      });
    return () => controller.abort();
  }, [search, embedded, index, entries, locale]);
  return (
    <div
      className="qr"
      onClick={(e) => {
        if (
          !go ||
          e.defaultPrevented ||
          e.button ||
          e.metaKey ||
          e.shiftKey ||
          e.ctrlKey ||
          e.altKey
        )
          return;
        const a = (e.target as Element).closest("a");
        if (
          a &&
          a.origin === location.origin &&
          a.pathname.startsWith("/docs/") &&
          !a.pathname.startsWith("/docs/images/") &&
          !a.getAttribute("href")?.startsWith("#")
        ) {
          e.preventDefault();
          go(a.pathname + a.search + a.hash);
        }
      }}
    >
      <title>{page.title + " · " + config.title}</title>
      <link rel="canonical" href={canonical} />
      {page.description && (
        <meta name="description" content={page.description} />
      )}
      <header className="qr-top">
        <div className="qr-menu">
          <IconButton
            label={l.menu}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <Close /> : <MenuIcon />}
          </IconButton>
        </div>
        <a
          className="qr-brand"
          href={embedded ? "/" : config.brand?.homeHref || "/"}
        >
          {brand || (
            <>
              {config.brand?.logo && (
                <img width="24" height="24" src={config.brand.logo} alt="" />
              )}
              {config.title}
            </>
          )}
        </a>
        <Button
          kind="ghost"
          aria-label={l.search}
          icon={<Search />}
          onClick={() => setSearch(true)}
        >
          <span className="qr-search">{l.search} ⌘ K</span>
        </Button>
        <Select
          label={l.language}
          hideLabel
          value={locale}
          options={languages.map((value) => ({
            value,
            label: names[value] || value,
          }))}
          onChange={(lang) => {
            onLocale?.(lang);
            navigate(href(page.slug, lang) + location.hash);
          }}
        />
        <IconButton label={l.theme} onClick={() => onTheme(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </IconButton>
      </header>
      <CommandPalette
        open={search}
        label={l.search}
        searchLabel={l.search}
        closeLabel={l.close}
        emptyLabel={l.empty}
        onClose={() => {
          setSearch(false);
          setQuery("");
        }}
        query={query}
        onQueryChange={setQuery}
        filter={false}
        commands={rankEntries(index, query).map((e) => ({
          id: e.slug,
          label: e.title,
          onSelect: () => navigate(href(e.slug)),
        }))}
      />
      <div className="qr-grid">
        <nav className="qr-nav" aria-label={l.menu} data-open={menu}>
          {config.navigation.map((group) => (
            <div key={group.title}>
              <strong>{group.labels?.[locale] || group.title}</strong>
              {group.items
                .filter((s) => titles.has(s))
                .map((s) => (
                  <a
                    key={s}
                    href={href(s)}
                    onClick={() => setMenu(false)}
                    aria-current={s === page.slug ? "page" : undefined}
                  >
                    {titles.get(s)}
                  </a>
                ))}
            </div>
          ))}
        </nav>
        <main className="qr-main">
          <article lang={page.contentLocale}>
            <h1>{page.title}</h1>
            {page.contentLocale !== locale && (
              <Notification
                tone="info"
                static
                title={
                  l.fallback +
                  " " +
                  (names[page.contentLocale] || page.contentLocale)
                }
              />
            )}
            {page.lastUpdated && (
              <small>
                {l.updated} {page.lastUpdated}
              </small>
            )}
            <div className="qr-text" ref={article}>
              <ArticleBody view={view} embedded={embedded} />
            </div>
          </article>
          {page.slug === config.defaultDoc && config.quickLinks?.length ? (
            <section>
              <h2>{l.links}</h2>
              {config.quickLinks.map((link) => {
                const dest = link.items.find((s) => titles.has(s));
                return dest ? (
                  <a key={link.id} className="qr-quick" href={href(dest)}>
                    <strong>
                      {link.title[locale] || link.title[config.defaultLocale]}
                    </strong>
                    {link.description[locale] ||
                      link.description[config.defaultLocale]}
                  </a>
                ) : null;
              })}
            </section>
          ) : null}
          {config.feedback && (
            <div className="qr-rating" aria-live="polite">
              {rated ? (
                l.thanks
              ) : (
                <>
                  {l.helpful}
                  {[true, false].map((ok) => (
                    <Button
                      key={String(ok)}
                      kind="secondary"
                      onClick={() => {
                        rate(true);
                        try {
                          localStorage.setItem(
                            "docs-feedback:" + locale + ":" + page.slug,
                            String(ok),
                          );
                        } catch {
                          /* storage unavailable */
                        }
                      }}
                    >
                      {ok ? l.yes : l.no}
                    </Button>
                  ))}
                </>
              )}
            </div>
          )}
          {pos >= 0 && (
            <footer>
              {pos > 0 && (
                <a href={href(neighbors[pos - 1])}>
                  <ArrowLeft />
                  {titles.get(neighbors[pos - 1])}
                </a>
              )}
              {pos < neighbors.length - 1 && (
                <a href={href(neighbors[pos + 1])}>
                  {titles.get(neighbors[pos + 1])}
                  <ArrowRight />
                </a>
              )}
            </footer>
          )}
        </main>
        <aside className="qr-toc">
          {outline.length > 0 && <strong>{l.outline}</strong>}
          {outline.map((h) => (
            <a href={"#" + h.id} key={h.id}>
              {h.text}
            </a>
          ))}
        </aside>
      </div>
    </div>
  );
}
