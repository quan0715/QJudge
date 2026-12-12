import { useSyncExternalStore } from "react";
import type { TranslatedQuestion } from "@/core/entities/questionTranslation.entity";

const listeners = new Set<() => void>();
const memory = new Map<string, string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function read(key: string) {
  try {
    return sessionStorage.getItem(key) ?? memory.get(key);
  } catch {
    return memory.get(key);
  }
}

function write(key: string, language: string) {
  memory.set(key, language);
  try {
    sessionStorage.setItem(key, language);
  } catch {
    // The preference still works in memory when browser storage is unavailable.
  }
}

export function useQuestionLanguage(
  contestId: string,
  question: TranslatedQuestion & { id: string },
) {
  const preferenceKey = `qjudge:question-language:${contestId}`;
  const questionKey = `${preferenceKey}:${question.id}`;
  const preferred = useSyncExternalStore(
    subscribe,
    () => read(questionKey) ?? read(preferenceKey),
    () => undefined,
  );
  const source = question.sourceLanguage;
  const languages = source
    ? [source, ...Object.keys(question.translations ?? {}).filter((lang) => lang !== source)]
    : [];
  const language = preferred && languages.includes(preferred) ? preferred : source;
  const fields = language && language !== source ? question.translations?.[language] : undefined;
  const select = (value: string) => {
    if (!languages.includes(value)) return;
    write(preferenceKey, value);
    write(questionKey, value);
    listeners.forEach((listener) => listener());
  };
  return { language, languages, fields, select };
}
