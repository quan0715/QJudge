import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  getContestTranslations,
  saveContestTranslation,
  startContestTranslations,
  type ContestTranslationBatch,
  type ContestTranslationChange,
  type ContestTranslationState,
} from "@/infrastructure/api/repositories";
import { useToast } from "@/shared/contexts";
import { useContestPolling } from "../../hooks/useContestPolling";
import { ContestTranslationsContext, type ContestTranslations } from "./ContestTranslations";
import { inProgress } from "./translationState";

const ACTIVE_POLL_MS = 1000;
// Source edits make translations stale on the server; re-read now and then while the editor is open.
const IDLE_POLL_MS = 20000;

const errorStatus = (error: unknown) =>
  typeof error === "object" && error && "status" in error ? Number((error as { status: unknown }).status) : 0;

/** Loads one contest's translations for its editor and keeps them current while jobs run. */
type Props = { contestId: string; children: ReactNode; instructions?: boolean };

export function ContestTranslationsProvider(props: Props) {
  return <TranslationSession key={JSON.stringify([props.contestId, !!props.instructions])} {...props} />;
}

function TranslationSession({ contestId, children, instructions = false }: Props) {
  const scope = instructions ? "instructions" : "questions";
  const { t } = useTranslation("contest");
  const { showToast } = useToast();
  const [state, setState] = useState<ContestTranslationState | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useRef<AbortController | null>(null);
  const mounted = useRef(false);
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
    if (!contestId || !mounted.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    try {
      const next = await getContestTranslations(contestId, controller.signal, scope);
      if (!controller.signal.aborted) apply(next);
    } catch {
      if (!controller.signal.aborted && !latest.current) {
        showToast({ kind: "error", title: t("translations.loadFailed") });
      }
    } finally {
      if (read.current === controller) read.current = null;
    }
  }, [contestId, apply, showToast, t, scope]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      read.current?.abort();
    };
  }, [refresh]);

  const active = state?.questions.some((q) => q.versions.some(inProgress));
  useContestPolling(async () => {
    // A slow read must still finish when jobs are polled every second.
    if (!read.current) await refresh();
  }, { intervalMs: active ? ACTIVE_POLL_MS : IDLE_POLL_MS, background: true });

  const start = useCallback(async (next: ContestTranslationBatch) => {
    setBusy(true);
    try {
      const result = await startContestTranslations(contestId, next, scope);
      if (!mounted.current) return true;
      read.current?.abort();
      batch.current = new Set(result.questions.flatMap((q) =>
        q.versions.filter(inProgress).map((v) => `${q.id}:${v.language}`)));
      apply(result);
      return true;
    } catch {
      if (mounted.current) showToast({ kind: "error", title: t("translations.saveFailed") });
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [apply, contestId, showToast, t, scope]);

  const save = useCallback(async (change: ContestTranslationChange) => {
    try {
      const result = await saveContestTranslation(contestId, change, scope);
      if (!mounted.current) return true;
      read.current?.abort();
      apply(result);
      return true;
    } catch (error) {
      if (!mounted.current) return false;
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

  return <ContestTranslationsContext.Provider value={value}>{children}</ContestTranslationsContext.Provider>;
}
