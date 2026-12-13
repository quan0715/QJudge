import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const kitDir = path.resolve(process.cwd(), "src/shared/ui/kit");
const allowedFiles = new Set(["EduUiProvider.tsx", "index.ts", "tokens.scss"]);
const violations = [];

if (!existsSync(kitDir)) {
  console.error("Missing src/shared/ui/kit directory");
  process.exit(1);
}

for (const entry of readdirSync(kitDir, { withFileTypes: true })) {
  if (!entry.isFile() || !allowedFiles.has(entry.name)) {
    violations.push(`src/shared/ui/kit/${entry.name}: only the thin @popcornt/ui adapter files are allowed`);
    continue;
  }
  const content = readFileSync(path.join(kitDir, entry.name), "utf8");
  for (const forbidden of ["@carbon/", "@/features/", "@/core/"]) {
    if (content.includes(forbidden)) {
      violations.push(`src/shared/ui/kit/${entry.name}: forbidden import '${forbidden}'`);
    }
  }
}

if (violations.length > 0) {
  console.error(violations.join("\n"));
  process.exit(1);
}

console.log("Kit package boundary passed (3 thin adapter files).");
