import fs from "node:fs";
import path from "node:path";
import { source } from "../app/source.server";

const root = path.resolve("build/client");
const routes = source.routes();
if (!routes.length) throw new Error("No article routes in the content source");

const broken = new Set<string>();
for (const route of routes) {
  const html = fs.readFileSync(path.join(root, route, "index.html"), "utf8");
  if (!html.includes("<h1") || !html.includes('rel="canonical"')) {
    throw new Error(`Missing article metadata at ${route}`);
  }
  for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)) {
    if (url.startsWith("//")) continue;
    const target = path.join(root, decodeURIComponent(url));
    const file = fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()
      ? path.join(target, "index.html")
      : target;
    if (!fs.existsSync(file)) broken.add(`${route} links to ${url}`);
  }
}
if (broken.size) throw new Error([...broken].join("\n"));
if (!fs.existsSync(path.join(root, "404.html"))) throw new Error("Missing 404.html");
console.log(`Checked metadata and internal links on ${routes.length} article pages`);
