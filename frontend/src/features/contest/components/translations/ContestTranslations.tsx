import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  getContestTranslations,
  saveContestTranslation,
  startContestTranslations,
  type ContestTranslationBatch,
  type ContestTranslationChange,
  type ContestTranslationQuestion,
  type ContestTranslationState,
} from "@/infrastructure/api/repositories";
import { useToast } from "@/shared/contexts";
import { inProgress } from "./translationState";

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

const Context = createContext<ContestTranslations | null>(null);

/** Null outside a contest editor, so shared editors render without translation tools. */
export const useContestTranslations = () => useContext(Context);

const ACTIVE_POLL_MS = 1000;
// Source edits make translations stale on the server; re-read now and then while the editor is open.
const IDLE_POLL_MS = 20000;

const errorStatus = (error: unknown) =>
  typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : 0;

/** Loads one contest's translations for its editor and keeps them current while jobs run. */
export function ContestTranslationsProvider({ contestId, children, instructions = false }: { contestId: string; children: ReactNode; instructions?: boolean }) {
  const scope = instructions ? "instructions" : "questions";
  const { t } = useTranslation("contest");
  const { showToast } = useToast();
  const [state, setState] = useState<ContestTranslationState | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const batch = useRef<Set<string> | null>(null);
  const latest = useRef<ContestTranslationState | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const apply = useCallback((next: ContestTranslationState) => {
    latest.current = next;
    setState(next);
    const running = next.questions.flatMap((q) => q.versions.filter(inProgress).map((v) => `${q.id}:${v.language}`));
    if (batch.current && running.length === 0) {
      const watched = batch.current;
      batch.current = null;
      const failed = next.questions.filter((q) =>
        q.versions.some((v) => watched.has(`${q.id}:${v.language}`) && v.status === "failed"),
      ).length;
      showToast(failed
        ? { kind: "error", title: t(instructions ? "translations.instructionFailed" : "translations.failed", { count: failed }) }
        : { kind: "success", title: t("translations.done") });
    }
  }, [instructions, showToast, t]);

  const refresh = useCallback(async () => {
    if (!contestId) return;
    const id = ++request.current;
    try {
      const next = await getContestTranslations(contestId, undefined, scope);
      if (id === request.current) apply(next);
    } catch {
      if (id === request.current && !state) showToast({ kind: "error", title: t("translations.loadFailed") });
    }
    // `state` only decides whether a first load failed; do not re-create refresh for every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contestId, apply, showToast, t, scope]);

  const active = Boolean(state?.questions.some((q) => q.versions.some(inProgress)));
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => void refresh(), active ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    return () => clearInterval(timer);
  }, [active, refresh]);

  const start = useCallback(async (next: ContestTranslationBatch) => {
    setBusy(true);
    try {
      const result = await startContestTranslations(contestId, next, scope);
      request.current++;
      batch.current = new Set(result.questions.flatMap((q) =>
        q.versions.filter(inProgress).map((v) => `${q.id}:${v.language}`)));
      apply(result);
      return true;
    } catch {
      showToast({ kind: "error", title: t("translations.saveFailed") });
      return false;
    } finally {
      setBusy(false);
    }
  }, [apply, contestId, showToast, t, scope]);

  const save = useCallback(async (change: ContestTranslationChange) => {
    try {
      const result = await saveContestTranslation(contestId, change, scope);
      request.current++;
      apply(result);
      return true;
    } catch (error) {
      const conflict = errorStatus(error) === 409;
      showToast({ kind: conflict ? "warning" : "error", title: t(conflict ? "translations.conflict" : "translations.saveFailed") });
      if (conflict) await refresh();
      return false;
    }
  }, [apply, contestId, refresh, showToast, t, scope]);

  const saveFields = useCallback((
    questionId: string, language: string, fields: Record<string, string>, sources: Record<string, string>,
  ) => {
    const run = () => {
      const revision = latest.current?.questions
        .find((q) => q.id === questionId)?.versions.find((v) => v.language === language)?.revision ?? "";
      return save({ question_id: questionId, language, revision, fields, sources });
    };
    const next = queue.current.then(run, run);
    queue.current = next;
    return next;
  }, [save]);

  const value = useMemo<ContestTranslations>(() => ({
    instructions,
    state,
    byQuestion: new Map((state?.questions ?? []).map((q) => [q.id, q])),
    busy,
    start,
    saveFields,
    save,
    refresh,
  }), [instructions, state, busy, start, saveFields, save, refresh]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
