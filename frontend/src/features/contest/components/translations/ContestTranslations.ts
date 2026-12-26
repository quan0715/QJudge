import { createContext, useContext } from "react";
import type {
  ContestTranslationBatch,
  ContestTranslationChange,
  ContestTranslationQuestion,
  ContestTranslationState,
} from "@/infrastructure/api/repositories";

export interface ContestTranslations {
  instructions?: boolean;
  state: ContestTranslationState | null;
  byQuestion: Map<string, ContestTranslationQuestion>;
  busy: boolean;
  start(batch: ContestTranslationBatch): Promise<boolean>;
  /**
   * Saves fields typed by hand with the source text each was written from; the server refuses a field whose
   * source has changed since. Saves run one after another, each against the newest revision.
   */
  saveFields(questionId: string, language: string, fields: Record<string, string>, sources: Record<string, string>): Promise<boolean>;
  save(change: ContestTranslationChange): Promise<boolean>;
  refresh(): Promise<void>;
}

export const ContestTranslationsContext = createContext<ContestTranslations | null>(null);

/** Null outside a contest editor, so shared editors render without translation tools. */
export const useContestTranslations = () => useContext(ContestTranslationsContext);
