export const QUESTION_LANGUAGE_NAMES: Record<string, string> = {
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  vi: "Tiếng Việt",
};

/** Only the versions available to this reader accompany the question. */
export interface TranslatedQuestion {
  sourceLanguage?: string;
  translations?: Record<string, Record<string, string>>;
}
