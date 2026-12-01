import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const sourceLanguage = "zh-TW";
const languages = [sourceLanguage, "en", "ja", "ko"];
const isBranch = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function leafKeys(value, path) {
  return isBranch(value)
    ? Object.entries(value).flatMap(([key, child]) => leafKeys(child, [...path, key]))
    : [path.join(".")];
}

function reconcile(reference, target, pluralCategories, changes, path = []) {
  const expected = new Map(Object.entries(reference));
  const current = isBranch(target) ? target : {};

  // i18next allows a source count string to translate to language-specific forms.
  for (const [key, value] of Object.entries(reference)) {
    if (typeof value !== "string" || !value.includes("{{count}}")) continue;
    const forms = pluralCategories.map((category) => key + "_" + category);
    const zero = key + "_zero";
    if (!forms.some((form) => Object.hasOwn(current, form)) && !Object.hasOwn(current, zero)) continue;
    if (!Object.hasOwn(current, key)) expected.delete(key);
    for (const form of forms) {
      if (!expected.has(form)) expected.set(form, value);
    }
    if (Object.hasOwn(current, zero) && !expected.has(zero)) expected.set(zero, value);
  }

  for (const key of Object.keys(current)) {
    if (!expected.has(key)) changes.extra.push(...leafKeys(current[key], [...path, key]));
  }

  return Object.fromEntries([...expected.keys()].sort().map((key) => {
    const value = expected.get(key);
    const childPath = [...path, key];
    if (isBranch(value)) {
      if (Object.hasOwn(current, key) && !isBranch(current[key])) changes.extra.push(childPath.join("."));
      return [key, reconcile(value, current[key], pluralCategories, changes, childPath)];
    }
    if (Object.hasOwn(current, key) && !isBranch(current[key])) return [key, current[key]];
    if (isBranch(current[key])) changes.extra.push(...leafKeys(current[key], childPath));
    changes.missing.push(childPath.join("."));
    return [key, value];
  }));
}

export function compareLocales(root = join(dirname(fileURLToPath(import.meta.url)), "../src/i18n/locales")) {
  const namespaces = new Set();
  const sources = new Map();
  for (const language of languages) {
    const directory = join(root, language);
    if (!existsSync(directory) && language !== sourceLanguage) continue;
    for (const file of readdirSync(directory).filter((name) => name.endsWith(".json"))) {
      const filename = join(directory, file);
      const data = JSON.parse(readFileSync(filename, "utf8"));
      if (!isBranch(data)) throw new Error(`Expected a translation object in ${filename}`);
      sources.set(filename, data);
      namespaces.add(file);
    }
  }
  if (!namespaces.size) throw new Error(`No translation namespaces in ${root}`);

  const comparisons = [];
  for (const file of [...namespaces].sort()) {
    const reference = sources.get(join(root, sourceLanguage, file));
    if (!reference) throw new Error(`Missing reference namespace ${sourceLanguage}/${file}`);
    for (const language of languages) {
      const filename = join(root, language, file);
      const current = sources.get(filename);
      const changes = { missing: [], extra: [] };
      const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
      const data = reconcile(reference, current, categories, changes);
      comparisons.push({ filename, language, file, absent: !current, ...changes, data });
    }
  }
  return comparisons;
}

export function writeLocales(comparisons) {
  for (const { filename, data } of comparisons) {
    mkdirSync(dirname(filename), { recursive: true });
    writeFileSync(filename, JSON.stringify(data, null, 2) + "\n");
  }
}
