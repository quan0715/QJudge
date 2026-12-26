import type { Config } from "@react-router/dev/config";
import fs from "node:fs";
import { source } from "./app/source.server";
import { hrefFor } from "../frontend/src/features/docs/reader/model";
export default {
  ssr: false,
  prerender: ["/", "/404", ...source.routes().map((p) => p.replace(/\/$/, ""))],
  buildEnd: async () => {
    const dir = "build/client/";
    const write = (name: string, text: string) =>
      fs.writeFileSync(dir + name, text);
    const { config } = source;
    const host = config.siteUrl.replace(/\/$/, "");
    const defaults = source
      .pages()
      .filter((p) => p.contentLocale === config.defaultLocale);
    for (const locale of config.locales) {
      const entries = source
        .all(locale)
        .map((p) => ({
          title: p.title,
          slug: p.slug,
          description: p.description,
          text: p.body,
          url: hrefFor(config, locale, p.slug),
        }));
      write("search-index." + locale + ".json", JSON.stringify(entries));
    }
    const url = (p: (typeof defaults)[number]) =>
      host + hrefFor(config, p.contentLocale, p.slug);
    const items = source
      .pages()
      .map(
        (p) =>
          "<url><loc>" +
          url(p).replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          "</loc></url>",
      )
      .join("");
    write(
      "sitemap.xml",
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        items +
        "</urlset>",
    );
    write(
      "robots.txt",
      "User-agent: *\nAllow: /\nSitemap: " + host + "/sitemap.xml\n",
    );
    write(
      "llms.txt",
      "# " +
        config.title +
        "\n\n" +
        defaults.map((p) => "- [" + p.title + "](" + url(p) + ")").join("\n"),
    );
    write(
      "llms-full.txt",
      defaults.map((p) => "# " + p.title + "\n\n" + p.body).join("\n\n"),
    );
    write(
      "404.html",
      fs
        .readFileSync(dir + "404/index.html", "utf8")
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, ""),
    );
  },
} satisfies Config;
