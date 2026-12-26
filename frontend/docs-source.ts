import fs from "node:fs";
import path from "node:path";
import type {
  Configuration,
  Snapshot,
} from "./src/features/docs/reader/model.ts";
import { makeIndex } from "./src/features/docs/reader/model.ts";

const segment = /^[\p{L}\p{N}_-]+$/u;
export function readSource(
  directory: string,
  parse: (raw: string) => { content: string; data: Record<string, unknown> },
) {
  const config: Configuration = JSON.parse(
    fs.readFileSync(path.join(directory, "config.json"), "utf8"),
  );
  const { locales, defaultLocale, fallbackLocale, defaultDoc, navigation } =
    config;
  if (
    !locales.every((lang) => segment.test(lang)) ||
    new Set(locales).size !== locales.length ||
    !locales.includes(defaultLocale) ||
    !locales.includes(fallbackLocale) ||
    !/^https?:$/.test(new URL(config.siteUrl).protocol) ||
    (config.basePath && !/^\/[a-zA-Z0-9_-]+$/.test(config.basePath))
  )
    throw new Error("Invalid documentation configuration");
  const drafts: string[] = [];
  const snapshot: Snapshot = { config, pages: [] };
  for (const contentLocale of locales) {
    const dir = path.join(directory, contentLocale);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs
      .readdirSync(dir, { recursive: true, encoding: "utf8" })
      .sort()) {
      if (!file.endsWith(".md")) continue;
      const slug = file.slice(0, -3).split(path.sep).join("/");
      if (!slug.split("/").every((s) => segment.test(s)))
        throw new Error("Invalid documentation slug: " + file);
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      if (raw.startsWith("---") && !/^---[ \t]*\r?\n/.test(raw))
        throw new Error("Expected YAML front matter: " + file);
      const { content, data } = parse(raw);
      if (data.draft === true) {
        drafts.push(contentLocale + "/" + slug + ".md");
        continue;
      }
      const heading = /^\s*#\s+([^\r\n]+)\r?\n?/.exec(content);
      snapshot.pages.push({
        slug,
        contentLocale,
        title: String(data.title || heading?.[1] || slug),
        body: content.slice(heading?.[0].length || 0).trim(),
        ...(data.description ? { description: String(data.description) } : {}),
        ...(data.lastUpdated ? { lastUpdated: String(data.lastUpdated) } : {}),
      });
    }
  }
  const index = makeIndex(snapshot);
  if (!index.view(defaultLocale, defaultDoc))
    throw new Error("Missing default document: " + defaultDoc);
  const known = new Set(snapshot.pages.map((p) => p.slug));
  for (const group of [...navigation, ...(config.quickLinks ?? [])])
    for (const slug of group.items)
      if (!known.has(slug)) throw new Error("Missing document: " + slug);
  return { snapshot, index, drafts };
}
