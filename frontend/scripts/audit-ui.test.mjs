import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { inventory, uiVersions } from "./audit-ui.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "edu-ui-inventory-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(name, text) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return { root, write };
}

test("detects a stale installation and a mismatched lock independently", (t) => {
  const { root, write } = fixture(t);
  write("package.json", '{"dependencies":{"@popcornt/ui":"1.0.0"}}');
  write("package-lock.json", '{"packages":{"node_modules/@popcornt/ui":{"version":"1.0.0"}}}');
  assert.equal(uiVersions(root).aligned, false);
  write("node_modules/@popcornt/ui/package.json", '{"version":"0.9.0"}');
  assert.equal(uiVersions(root).aligned, false);
  write("node_modules/@popcornt/ui/package.json", '{"version":"1.0.0"}');
  assert.equal(uiVersions(root).aligned, true);
  write("package-lock.json", '{"packages":{}}');
  assert.equal(uiVersions(root).aligned, false);
});

test("counts reachable runtime imports per file across cycles, aliases and lazy chunks", (t) => {
  const { root, write } = fixture(t);
  write("tsconfig.app.json", '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}');
  write("src/main.tsx", [
    'import type { ButtonProps } from "@carbon/react";',
    'import { type Icon } from "@carbon/icons-react";',
    'export type { Chart } from "@carbon/charts";',
    'export * from "@/entry";',
    'import "./theme.scss";',
    'import("./lazy");',
    'import("./missing");',
  ].join("\n"));
  write("src/entry.ts", 'import "./main"; export { Button } from "@popcornt/ui";');
  write("src/lazy.tsx", [
    'import { type Props, Button } from "@carbon/react";',
    'import { Tile } from "@carbon/react";',
    'import { Add } from "@carbon/icons-react";',
  ].join("\n"));
  write("src/orphan.ts", 'import "@carbon/charts";');
  const result = inventory(root);
  assert.equal(result.reachable, 3);
  assert.equal(result.carbon, 1);
  assert.equal(result.charts, 0);
  assert.equal(result.sharedUi, 1);
  assert.deepEqual(result.files["src/lazy.tsx"], ["@carbon/react", "@carbon/icons-react"]);
  assert.deepEqual(result.unresolved, [{ path: "src/main.tsx", name: "./missing" }]);
});
