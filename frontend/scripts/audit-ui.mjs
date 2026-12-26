import { existsSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const ui = "@popcornt/ui";

export function uiVersions(root) {
  const installed = resolve(root, "node_modules", ui, "package.json");
  const versions = {
    declared: readJson(resolve(root, "package.json")).dependencies[ui] ?? null,
    locked: readJson(resolve(root, "package-lock.json")).packages["node_modules/" + ui]?.version ?? null,
    installed: existsSync(installed) ? readJson(installed).version : null,
  };
  return { ...versions, aligned: Boolean(versions.declared) && new Set(Object.values(versions)).size === 1 };
}

function runtimeImport(node) {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const spec = node.arguments[0];
    return spec && ts.isStringLiteralLike(spec) ? spec.text : undefined;
  }
  if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) return;
  const clause = ts.isImportDeclaration(node) ? node.importClause : node;
  if (clause?.isTypeOnly) return;
  const elements = ts.isImportDeclaration(node) ? clause?.namedBindings?.elements : node.exportClause?.elements;
  if (!clause?.name && elements?.length && elements.every((item) => item.isTypeOnly)) return;
  return node.moduleSpecifier?.text;
}

export function inventory(root) {
  const config = ts.readConfigFile(resolve(root, "tsconfig.app.json"), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const cache = ts.createModuleResolutionCache(root, (file) => file, options);
  const seen = new Set();
  const files = {};
  const unresolved = [];
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const path = relative(root, file).split(sep).join("/");
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
    const imports = new Set();
    function collect(node) {
      const name = runtimeImport(node);
      if (name) imports.add(name);
      ts.forEachChild(node, collect);
    }
    collect(source);
    for (const name of imports) {
      if (name.startsWith("@carbon/") || name === ui || name.startsWith(ui + "/")) {
        (files[path] ??= []).push(name);
      } else if (/^(?:\.|@\/|@copilot(?:\/|$))/.test(name)) {
        if (/\.(?:css|scss|svg|png|jpe?g|webp|json|woff2?|gif|md|html)(?:\?|$)/i.test(name)) continue;
        const target = ts.resolveModuleName(name, file, options, ts.sys, cache).resolvedModule;
        if (!target) unresolved.push({ path, name });
        else if (target.resolvedFileName.startsWith(resolve(root, "src") + sep) &&
                 /(?<!\.d)\.tsx?$/.test(target.resolvedFileName)) visit(target.resolvedFileName);
      }
    }
  };
  visit(resolve(root, "src/main.tsx"));
  const count = (prefix) => Object.values(files).filter((names) =>
    names.some((name) => name.startsWith(prefix))).length;
  return { reachable: seen.size, carbon: count("@carbon/"), react: count("@carbon/react"),
    icons: count("@carbon/icons-react"), charts: count("@carbon/charts"), sharedUi: count(ui),
    files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))), unresolved };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const versions = uiVersions(root);
  const report = inventory(root);
  console.log(JSON.stringify({ versions, ...report }, null, 2));
  if (!versions.aligned || report.unresolved.length) process.exitCode = 1;
}
