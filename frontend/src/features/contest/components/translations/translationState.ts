import type { TFunction } from "i18next";
import type { StatusTone } from "@/shared/ui/kit";
import { QUESTION_LANGUAGES } from "@/core/entities/questionTranslation.entity";
import type {
  ContestTranslationQuestion,
  ContestTranslationVersion,
} from "@/infrastructure/api/repositories";

/** What a question's translations need from the teacher, most urgent first. */
export type TranslationNeed = "running" | "failed" | "review" | "stale";

const NEED_ORDER: TranslationNeed[] = ["running", "failed", "review", "stale"];

export const TRANSLATION_NEED_TONE: Record<TranslationNeed, StatusTone> = {
  running: "accent",
  failed: "danger",
  review: "warning",
  stale: "warning",
};

export const inProgress = (version: ContestTranslationVersion) =>
  version.status === "queued" || version.status === "running";

export function versionNeed(version: ContestTranslationVersion): TranslationNeed | null {
  if (inProgress(version)) return "running";
  if (version.status === "failed") return "failed";
  if (Object.keys(version.suggestions).length > 0) return "review";
  if (version.stale_fields.length > 0) return "stale";
  return null;
}

export function questionNeed(question: ContestTranslationQuestion | undefined): TranslationNeed | null {
  if (!question) return null;
  const needs = new Set(question.versions.map(versionNeed));
  return NEED_ORDER.find((need) => needs.has(need)) ?? null;
}

/** The languages a batch starts with: English, or Traditional Chinese when the paper is already English. */
export function defaultTargets(questions: ContestTranslationQuestion[]): string[] {
  const sources = new Set(questions.map((question) => question.source_language));
  return sources.size === 1 && sources.has("en") ? ["zh-TW"] : ["en"];
}

/** Questions a batch would send: a target language missing, out of date, or failed. */
export function pendingQuestions(
  questions: ContestTranslationQuestion[],
  targets: string[],
  source = "",
): ContestTranslationQuestion[] {
  return questions.filter((question) => {
    if (!Object.keys(question.fields).length) return false;
    const from = source || question.source_language;
    return targets.some((language) => {
      if (language === from) return false;
      const version = question.versions.find((item) => item.language === language);
      return !version || version.status === "failed" || version.stale_fields.length > 0;
    });
  });
}

/** Source fields in reading order; options follow their index. */
export function orderedFields(fields: Record<string, string>): string[] {
  const rank = ["title", "group_title", "group_stem", "prompt", "description", "input_description", "output_description", "hint"];
  const position = (key: string) => {
    const option = /^option_(\d+)$/.exec(key);
    if (option) return rank.length + Number(option[1]);
    const index = rank.indexOf(key);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return Object.keys(fields).sort((a, b) => position(a) - position(b));
}

export function fieldLabel(t: TFunction, key: string): string {
  const option = /^option_(\d+)$/.exec(key);
  if (option) return t("translations.field.option", { letter: String.fromCharCode(65 + Number(option[1])) });
  return t(`translations.field.${key}`, key);
}

export const isQuestionLanguage = (value: string) => (QUESTION_LANGUAGES as readonly string[]).includes(value);
