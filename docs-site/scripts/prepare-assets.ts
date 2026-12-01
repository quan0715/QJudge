import fs from "node:fs";
import path from "node:path";
import { contentDir, source } from "../app/source.server";

fs.rmSync("public", { recursive: true, force: true });
fs.mkdirSync("public/docs", { recursive: true });

for (const [from, to] of [
  [path.join(contentDir, "images"), "public/docs/images"],
  ["../frontend/public/brand", "public/brand"],
]) {
  if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true });
}

for (const { contentLocale, slug } of source.pages()) {
  const article = path.join(contentLocale, slug + ".md");
  const out = path.join("public/docs", article);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(contentDir, article), out);
}

fs.copyFileSync("../frontend/pages/docs-worker.js", "public/_worker.js");
