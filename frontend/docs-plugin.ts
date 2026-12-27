import type { Plugin } from "vite";
import path from "node:path";
import { unlinkSync, existsSync } from "node:fs";
import matter from "gray-matter";
import { readSource } from "./docs-source.ts";

export function eduDocs(dir: string): Plugin {
  const id = "virtual:edu-docs";
  let content = readSource(dir, matter);
  return {
    name: "edu-docs",
    resolveId(name) {
      if (name === id) return "\0" + id;
    },
    load(name) {
      if (name === "\0" + id)
        return "export default " + JSON.stringify(content.snapshot);
    },
    configureServer(server) {
      server.watcher.on("all", (_, file) => {
        if (file.startsWith(dir + path.sep) && /\.(md|json)$/.test(file)) {
          content = readSource(dir, matter);
          const mod = server.moduleGraph.getModuleById("\0" + id);
          if (mod) server.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: "full-reload" });
        }
      });
      server.middlewares.use((req, res, next) => {
        let file;
        try {
          file = decodeURIComponent(req.url?.split("?")[0] || "");
        } catch {
          return next();
        }
        if (
          file.startsWith("/docs/") &&
          content.drafts.includes(file.slice(6))
        ) {
          res.statusCode = 404;
          res.end();
          return;
        }
        next();
      });
    },
    writeBundle({ dir: out }) {
      // Vite also copies public/ verbatim. Never include unpublished Markdown in the output.
      if (!out) return;
      for (const draft of content.drafts) {
        const file = path.resolve(out, "docs", draft);
        if (file !== path.resolve(dir, draft) && existsSync(file))
          unlinkSync(file);
      }
    },
  };
}
