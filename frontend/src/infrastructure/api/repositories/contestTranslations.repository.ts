import { httpClient, requestJson } from "@/infrastructure/api/http.client";

export interface ContestTranslationVersion {
  language: string;
  fields: Record<string, string>;
  stale_fields: string[];
  suggestions: Record<string, string>;
  status: "idle" | "queued" | "running" | "failed";
  revision: string;
}

export interface ContestTranslationQuestion {
  id: string;
  source_language: string;
  fields: Record<string, string>;
  versions: ContestTranslationVersion[];
}

type TranslationState = { questions: ContestTranslationQuestion[]; can_edit: boolean };
const url = (contestId: string) => `/api/v1/contests/${contestId}/translations/`;
const localErrors = { suppressGlobalError: true };
export const getContestTranslations = (contestId: string, signal?: AbortSignal) =>
  requestJson<TranslationState>(httpClient.get(url(contestId), { ...localErrors, signal }));

export const startContestTranslations = (
  contestId: string,
  batch: { target_languages: string[]; question_ids?: string[]; source_language?: string },
) => requestJson<TranslationState>(httpClient.post(url(contestId), batch, localErrors));

export const saveContestTranslation = (
  contestId: string,
  change: { question_id: string; source_language: string } |
    { question_id: string; language: string; revision: string; fields: Record<string, string> },
) => requestJson<TranslationState>(httpClient.patch(url(contestId), change, localErrors));
