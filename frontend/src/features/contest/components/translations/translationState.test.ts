import { expect, it } from "vitest";
import type { ContestTranslationQuestion, ContestTranslationVersion } from "@/infrastructure/api/repositories";
import { defaultTargets, orderedFields, pendingQuestions, questionNeed } from "./translationState";

const version = (patch: Partial<ContestTranslationVersion>): ContestTranslationVersion => ({
  language: "en", fields: { prompt: "Q" }, stale_fields: [], suggestions: {}, status: "idle", revision: "r", ...patch,
});
const question = (patch: Partial<ContestTranslationQuestion>): ContestTranslationQuestion => ({
  id: "q1", source_language: "zh-TW", fields: { prompt: "題目" }, versions: [], ...patch,
});

it("reports the most urgent need across a question's languages", () => {
  expect(questionNeed(question({ versions: [version({})] }))).toBeNull();
  expect(questionNeed(question({ versions: [version({ stale_fields: ["prompt"] })] }))).toBe("stale");
  expect(questionNeed(question({
    versions: [version({ stale_fields: ["prompt"] }), version({ language: "ja", status: "failed" })],
  }))).toBe("failed");
  expect(questionNeed(question({
    versions: [version({ status: "failed" }), version({ language: "ja", status: "queued" })],
  }))).toBe("running");
  expect(questionNeed(question({ versions: [version({ stale_fields: ["prompt"], suggestions: { prompt: "Q2" } })] }))).toBe("review");
});

it("sends only questions missing, out of date or failed in a chosen language", () => {
  const questions = [
    question({ id: "fresh", versions: [version({})] }),
    question({ id: "missing" }),
    question({ id: "stale", versions: [version({ stale_fields: ["prompt"] })] }),
    question({ id: "english", source_language: "en" }),
    question({ id: "empty", fields: {} }),
  ];
  expect(pendingQuestions(questions, ["en"]).map((q) => q.id)).toEqual(["missing", "stale"]);
  expect(pendingQuestions(questions, ["ja"]).map((q) => q.id)).toEqual(["fresh", "missing", "stale", "english"]);
});

it("defaults to English unless the whole paper is English", () => {
  expect(defaultTargets([question({})])).toEqual(["en"]);
  expect(defaultTargets([question({ source_language: "en" })])).toEqual(["zh-TW"]);
});

it("orders fields as a reader meets them", () => {
  expect(orderedFields({ option_1: "", hint: "", option_0: "", title: "", description: "" }))
    .toEqual(["title", "description", "hint", "option_0", "option_1"]);
});
