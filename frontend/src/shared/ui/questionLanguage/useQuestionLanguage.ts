import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { QuestionTranslationFields, TranslatedQuestion } from "@/core/entities/questionTranslation.entity";

const storageKey = (scope: string, questionId: string) => `qjudge:question-original:${scope}:${questionId}`;

function readFlag(key: string) {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export interface QuestionLanguage {
  /** The translation in the student's interface language, or nothing when they read the original. */
  fields?: QuestionTranslationFields;
  /** A translation in the interface language exists, so the original toggle is useful. */
  translated: boolean;
  showOriginal: boolean;
  toggleOriginal(): void;
}

/**
 * The question in the student's interface language. Only complete, current translations reach students,
 * so a question with one shows it whole; "original" is remembered per question for this tab.
 */
export function useQuestionLanguage(question: TranslatedQuestion | undefined, scope: string, questionId: string): QuestionLanguage {
  const { i18n } = useTranslation();
  const language = i18n?.resolvedLanguage ?? i18n?.language ?? "";
  const key = storageKey(scope, questionId);
  const [original, setOriginal] = useState<{ key: string; value: boolean }>(() => ({ key, value: readFlag(key) }));
  const showOriginal = original.key === key ? original.value : readFlag(key);
  const available = question?.sourceLanguage !== language ? question?.translations?.[language] : undefined;
  const translated = Boolean(available && Object.keys(available).length);

  const toggleOriginal = useCallback(() => {
    const next = !showOriginal;
    setOriginal({ key, value: next });
    try {
      if (next) sessionStorage.setItem(key, "1");
      else sessionStorage.removeItem(key);
    } catch {
      // Storage can be blocked; the choice then lasts until the page reloads.
    }
  }, [key, showOriginal]);

  return {
    fields: translated && !showOriginal ? available : undefined,
    translated,
    showOriginal,
    toggleOriginal,
  };
}
