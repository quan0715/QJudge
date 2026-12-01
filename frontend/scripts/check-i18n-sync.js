#!/usr/bin/env node
import { compareLocales } from "./localeCatalog.js";

const comparisons = compareLocales();
for (const { language, file, absent, missing, extra } of comparisons) {
  if (absent) console.log(`${language}/${file}: missing file`);
  for (const [label, keys] of [["missing", missing], ["extra", extra]]) {
    if (keys.length) {
      console.log(`${language}/${file}: ${keys.length} ${label} key(s) — ${keys.slice(0, 5).join(", ")}`);
    }
  }
  if (absent || missing.length || extra.length) process.exitCode = 1;
}
if (!process.exitCode) console.log("All translation namespaces are synchronized.");
