import { httpClient, requestJson } from "@/infrastructure/api/http.client";

type ContestTranslationStatus = "idle" | "queued" | "running" | "failed";

/** One language of one question, as the teacher's dashboard sees it. */
export interface ContestTranslationVersion {
  language: string;
  fields: Record<string, string>;
  /** Fields whose source changed or that were never translated. */
  stale_fields: string[];
  /** AI output for fields the teacher edited by hand. */
  suggestions: Record<string, string>;
  status: ContestTranslationStatus;
  /** Sent back with an edit; a different value means someone else changed it first. */
  revision: string;
}

export interface ContestTranslationQuestion {
  /** The exam question id (paper) or the contest problem binding id (coding). */
  id: string;
  source_language: string;
  fields: Record<string, string>;
  versions: ContestTranslationVersion[];
}

export interface ContestTranslationState {
  can_edit: boolean;
  questions: ContestTranslationQuestion[];
}

export interface ContestTranslationBatch {
  target_languages: string[];
  source_language?: string;
  question_ids?: string[];
}

export type ContestTranslationChange =
  | { question_id: string; source_language: string }
  | { question_id: string; language: string; revision: string; fields: Record<string, string>; sources: Record<string, string> };

const url = (contestId: string) => `/api/v1/contests/${contestId}/translations/`;
const localErrors = { suppressGlobalError: true };

export const getContestTranslations = (contestId: string, signal?: AbortSignal) =>
  requestJson<ContestTranslationState>(httpClient.get(url(contestId), { ...localErrors, signal }));

export const startContestTranslations = (contestId: string, batch: ContestTranslationBatch) =>
  requestJson<ContestTranslationState>(httpClient.post(url(contestId), batch, localErrors));

export const saveContestTranslation = (contestId: string, change: ContestTranslationChange) =>
  requestJson<ContestTranslationState>(httpClient.patch(url(contestId), change, localErrors));
