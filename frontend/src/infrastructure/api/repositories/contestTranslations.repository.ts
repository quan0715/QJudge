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

type Scope = "questions" | "instructions";
const url = (contestId: string, scope: Scope) =>
  `/api/v1/contests/${contestId}/translations/${scope === "instructions" ? "?scope=instructions" : ""}`;
const localErrors = { suppressGlobalError: true };

// Translations are an aid to the editor: an unexpected reply reads as "nothing translated" instead of
// breaking the screens that show them.
const readState = (reply: Promise<Response>) => requestJson<unknown>(reply).then((data): ContestTranslationState => {
  const state = data as Partial<ContestTranslationState> | null;
  return Array.isArray(state?.questions)
    ? { can_edit: Boolean(state.can_edit), questions: state.questions }
    : { can_edit: false, questions: [] };
});

export const getContestTranslations = (contestId: string, signal?: AbortSignal, scope: Scope = "questions") =>
  readState(httpClient.get(url(contestId, scope), { ...localErrors, signal }));

export const startContestTranslations = (contestId: string, batch: ContestTranslationBatch, scope: Scope = "questions") =>
  readState(httpClient.post(url(contestId, scope), batch, localErrors));

export const saveContestTranslation = (contestId: string, change: ContestTranslationChange, scope: Scope = "questions") =>
  readState(httpClient.patch(url(contestId, scope), change, localErrors));
