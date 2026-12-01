import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { compareLocales, writeLocales } from "../../scripts/localeCatalog.js";

describe("translation catalog maintenance", () => {
  let root: string;

  function put(language: string, value: unknown) {
    mkdirSync(join(root, language), { recursive: true });
    writeFileSync(join(root, language, "new.json"), JSON.stringify(value));
  }

  beforeEach(() => { root = mkdtempSync(join(tmpdir(), "qjudge-locales-")); });
  afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  it("discovers new namespaces, keeps translated plurals, and syncs missing or extra keys", () => {
    const source = { panel: { count: "{{count}} 題", heading: "標題" } };
    put("zh-TW", source);
    const forms = { count_one: "{{count}} question", count_other: "{{count}} questions" };
    put("en", { panel: { ...forms, retired: "unused" } });
    const comparisons = compareLocales(root);
    expect(comparisons.find(({ language }) => language === "en")).toMatchObject({
      missing: ["panel.heading"], extra: ["panel.retired"],
    });
    expect(comparisons.find(({ language }) => language === "ja")).toMatchObject({ absent: true });
    writeLocales(comparisons);
    expect(JSON.parse(readFileSync(join(root, "en/new.json"), "utf8"))).toEqual({
      panel: { ...forms, heading: "標題" },
    });
    expect(JSON.parse(readFileSync(join(root, "ja/new.json"), "utf8"))).toEqual(source);
    for (const comparison of compareLocales(root)) {
      expect(comparison).toMatchObject({ missing: [], extra: [], absent: false });
    }
  });

  it("reports a missing plural form and retains the available translation", () => {
    put("zh-TW", { count: "{{count}} 題" });
    put("en", { count_one: "One question" });
    expect(compareLocales(root).find(({ language }) => language === "en")).toMatchObject({
      missing: ["count_other"], extra: [],
      data: { count_one: "One question", count_other: "{{count}} 題" },
    });
  });

  it("reports a target-only namespace and leaves malformed translations intact", () => {
    put("zh-TW", {});
    put("en", {});
    const target = join(root, "en/retired.json");
    writeFileSync(target, "{}");
    expect(() => compareLocales(root)).toThrow("Missing reference namespace zh-TW/retired.json");
    writeFileSync(target, "{");
    expect(() => writeLocales(compareLocales(root))).toThrow();
    expect(readFileSync(target, "utf8")).toBe("{");
  });
});
