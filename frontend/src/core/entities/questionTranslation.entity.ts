/** Languages a contest question can be translated into; the same set as the interface languages. */
export const QUESTION_LANGUAGES = ["zh-TW", "en", "ja", "ko"] as const;
export type QuestionLanguage = (typeof QUESTION_LANGUAGES)[number];

export const QUESTION_LANGUAGE_NAMES: Record<QuestionLanguage, string> = {
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
};

/** Field values keyed by field name: title, description, prompt, option_0 and so on. */
export type QuestionTranslationFields = Record<string, string>;

/** A question as a reader receives it: the source language and the up-to-date translations only. */
export interface TranslatedQuestion {
  sourceLanguage?: string;
  translations?: Record<string, QuestionTranslationFields>;
}
