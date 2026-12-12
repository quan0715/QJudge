import type {
  ContestTranslationQuestion,
  ContestTranslationVersion,
} from "@/infrastructure/api/repositories/contestTranslations.repository";

import { QUESTION_LANGUAGE_NAMES } from "@/core/entities/questionTranslation.entity";

export const languageOptions = Object.entries(QUESTION_LANGUAGE_NAMES).map(([value, label]) => ({ value, label }));
export const languageName = (code: string) =>
  languageOptions.find(({ value }) => value === code)?.label ?? code;
export const inProgress = (v: ContestTranslationVersion) => v.status === "queued" || v.status === "running";
export const needsUpdate = (v: ContestTranslationVersion) =>
  v.status === "failed" || v.stale_fields.some(key => !(key in v.suggestions));

export function pendingPairs(questions: ContestTranslationQuestion[], targets: string[], source?: string) {
  return questions.flatMap(q => targets.filter(language => {
    if (!(Object.values(q.fields).some(v => v.trim())) || language === (source || q.source_language)) return false;
    const version = q.versions.find(v => v.language === language);
    return !version || (!inProgress(version) && (needsUpdate(version) || (source && source !== q.source_language)));
  }).map(language => ({ id: q.id, language })));
}
