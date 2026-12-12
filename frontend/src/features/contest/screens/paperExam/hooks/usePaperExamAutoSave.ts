import { useCallback, useEffect, useRef, useState } from "react";
import {
  submitExamAnswer,
  getExamAnswerDraft,
  clearExamAnswerDraft,
  saveExamAnswerDraft,
} from "@/infrastructure/api/repositories/examAnswers.repository";
import type {
  ExamQuestionAnswerFormat,
  ExamQuestionType,
  OpenAnswerDocument,
} from "@/core/entities/contest.entity";
import { isOpenAnswerDocument } from "@/shared/ui/editor/openAnswerDocument";

const AUTO_SAVE_DELAY = 2000;

export type SaveStatus = "idle" | "saving" | "saved" | "error";

type PendingSave = { payload: ExamAnswerPayload; timeout?: ReturnType<typeof setTimeout> };

type ExamAnswerPayload = { selected: unknown } | { text: string } | { document: OpenAnswerDocument };

const OBJECTIVE_TYPES: ExamQuestionType[] = [
  "true_false",
  "single_choice",
  "multiple_choice",
];

function unwrapDraftValue(answer: Record<string, unknown>): unknown {
  if ("selected" in answer) return answer.selected;
  if ("document" in answer && isOpenAnswerDocument(answer.document)) return answer.document;
  if ("text" in answer) return answer.text;
  return answer;
}

export function buildExamAnswerPayload(
  value: unknown,
  questionType?: ExamQuestionType,
  _answerFormat?: ExamQuestionAnswerFormat,
): ExamAnswerPayload {
  if (questionType && OBJECTIVE_TYPES.includes(questionType)) {
    return { selected: value };
  }

  if (isOpenAnswerDocument(value)) {
    return { document: value };
  }

  if (typeof value === "string") {
    return { text: value };
  }

  return { selected: value };
}

export function usePaperExamAutoSave({
  contestId,
  questionIds,
  draftScope,
  savedVersions,
  setAnswers,
}: {
  contestId: string | undefined;
  /** IDs of all questions – used to restore drafts on mount. */
  questionIds?: string[];
  draftScope?: string;
  savedVersions?: Record<string, string> | null;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
}) {
  const pendingSaves = useRef(new Map<string, PendingSave>());
  const latestEdits = useRef(new Map<string, PendingSave>());
  const inFlightSaves = useRef(new Set<Promise<void>>());
  const savesByQuestion = useRef(new Map<string, Promise<void>>());
  const flushing = useRef(false);
  const [failures, setFailures] = useState<Map<string, "invalid" | "offline">>(new Map());
  const failed = useRef(new Map<string, "invalid" | "offline">());
  const updateFailure = useCallback((id: string, reason?: "invalid" | "offline") => {
    if (reason) failed.current.set(id, reason);
    else if (!failed.current.delete(id)) return;
    setFailures(new Map(failed.current));
  }, []);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");

  const hasPendingWork = useCallback(
    () => pendingSaves.current.size > 0 || inFlightSaves.current.size > 0,
    [],
  );

  useEffect(() => {
    if (!contestId || !questionIds) return;
    const active = new Set(questionIds);
    let removed = false;
    for (const id of latestEdits.current.keys()) {
      if (active.has(id)) continue;
      clearTimeout(pendingSaves.current.get(id)?.timeout);
      pendingSaves.current.delete(id);
      latestEdits.current.delete(id);
      if (draftScope) clearExamAnswerDraft(draftScope, id);
      updateFailure(id);
      removed = true;
    }
    if (removed) setSaveStatus(hasPendingWork() ? "saving" : "saved");
  }, [contestId, questionIds, hasPendingWork, draftScope, updateFailure]);

  const savePendingAnswer = useCallback((questionId: string, entry: PendingSave) => {
    const pending = pendingSaves.current;
    const running = inFlightSaves.current;
    const latest = latestEdits.current;
    const byQuestion = savesByQuestion.current;
    if (entry.timeout) clearTimeout(entry.timeout);
    entry.timeout = undefined;
    if (pending.get(questionId) === entry) pending.delete(questionId);
    // Writes for the same answer must reach the server in edit order.
    const previous = byQuestion.get(questionId);
    const send = async () => {
      if (pendingSaves.current !== pending) throw new Error("Exam changed while saving answers");
      if (!latest.has(questionId)) return;
      return submitExamAnswer(contestId!, questionId, entry.payload);
    };
    const response = previous ? previous.catch(() => {}).then(send) : send();
    const request = response.then(
      () => {
        running.delete(request);
        if (byQuestion.get(questionId) === request) byQuestion.delete(questionId);
        if (pendingSaves.current === pending) {
          if (latest.get(questionId) === entry) {
            if (draftScope) clearExamAnswerDraft(draftScope, questionId, entry.payload);
            updateFailure(questionId);
          }
          setSaveStatus(hasPendingWork() ? "saving" : "saved");
        }
      },
      (error: unknown) => {
        running.delete(request);
        if (byQuestion.get(questionId) === request) byQuestion.delete(questionId);
        if (!latest.has(questionId)) {
          if (pendingSaves.current === pending) setSaveStatus(hasPendingWork() ? "saving" : "saved");
          return;
        }
        // A failed save remains retryable without replacing a newer edit.
        if (latest.get(questionId) === entry) {
          pending.set(questionId, entry);
          const status = (error as {status?: number} | null)?.status;
          updateFailure(questionId, status === 400 || status === 422 ? "invalid" : "offline");
        }
        if (pendingSaves.current === pending) setSaveStatus("error");
        throw error;
      },
    );
    running.add(request);
    byQuestion.set(questionId, request);
    return request;
  }, [contestId, draftScope, hasPendingWork, updateFailure]);

  // Blur, navigation and backgrounding only accelerate the same debounced edit.
  const saveIfDirty = useCallback((id: string) => {
    const entry = pendingSaves.current.get(id);
    if (entry && !flushing.current && !failed.current.has(id)) {
      void savePendingAnswer(id, entry).catch(() => {});
    }
  }, [savePendingAnswer]);

  useEffect(() => {
    const saveOnHide = () => {
      if (document.hidden) pendingSaves.current.forEach((_, id) => saveIfDirty(id));
    };
    const warnIfPending = (event: BeforeUnloadEvent) => {
      if (hasPendingWork()) event.preventDefault();
    };
    document.addEventListener("visibilitychange", saveOnHide);
    window.addEventListener("beforeunload", warnIfPending);
    return () => {
      document.removeEventListener("visibilitychange", saveOnHide);
      window.removeEventListener("beforeunload", warnIfPending);
    };
  }, [hasPendingWork, saveIfDirty]);

  const flushAll = useCallback(async () => {
    const pending = pendingSaves.current;
    const running = inFlightSaves.current;
    flushing.current = true;
    try {
      // Drain every valid edit even when a different question blocks hand-in.
      const tried = new Set<PendingSave>();
      let error: unknown;
      while (pending.size || running.size) {
        const batch = [...running];
        for (const [id, entry] of pending) {
          if (entry.timeout) clearTimeout(entry.timeout);
          entry.timeout = undefined;
          if (savesByQuestion.current.has(id) || failed.current.get(id) === "invalid" || tried.has(entry)) continue;
          tried.add(entry);
          batch.push(savePendingAnswer(id, entry));
        }
        if (!batch.length) throw error ?? new Error("Invalid answer");
        const results = await Promise.allSettled(batch);
        if (pendingSaves.current !== pending) throw new Error("Exam changed while saving answers");
        error ??= results.find((result) => result.status === "rejected")?.reason;
      }
    } finally {
      if (pendingSaves.current === pending) flushing.current = false;
    }
  }, [savePendingAnswer]);

  useEffect(() => () => {
    // Drafts were persisted when edited. Never write an older queued payload here.
    for (const entry of pendingSaves.current.values()) {
      if (entry.timeout) clearTimeout(entry.timeout);
    }
    pendingSaves.current = new Map();
    latestEdits.current = new Map();
    inFlightSaves.current = new Set();
    savesByQuestion.current = new Map();
    failed.current = new Map();
    flushing.current = false;
  }, [contestId]);

  const queue = useCallback(
    (questionId: string, value: unknown, payload: ExamAnswerPayload) => {
      setAnswers((prev) => ({ ...prev, [questionId]: value }));
      if (!contestId) return;
      updateFailure(questionId);
      if (draftScope) saveExamAnswerDraft(draftScope, questionId, payload);
      const existing = pendingSaves.current.get(questionId);
      if (existing?.timeout) clearTimeout(existing.timeout);

      setSaveStatus("saving");
      const entry: PendingSave = { payload };
      if (!flushing.current) {
        entry.timeout = setTimeout(() => {
          void savePendingAnswer(questionId, entry).catch(() => {});
        }, AUTO_SAVE_DELAY);
      }
      latestEdits.current.set(questionId, entry);
      pendingSaves.current.set(questionId, entry);
    },
    [contestId, draftScope, savePendingAnswer, setAnswers, updateFailure],
  );

  const handleAnswerChange = useCallback((
    id: string, value: unknown, type?: ExamQuestionType, format?: ExamQuestionAnswerFormat,
  ) => queue(id, value, buildExamAnswerPayload(value, type, format)), [queue]);

  // A restored draft is unsaved work, even if the student goes straight to hand-in.
  useEffect(() => {
    if (!draftScope || !savedVersions || !questionIds) return;
    for (const id of questionIds) {
      if (latestEdits.current.has(id)) continue;
      const draft = getExamAnswerDraft(draftScope, id, savedVersions[id]);
      if (draft && ("selected" in draft || "document" in draft || "text" in draft)) {
        queue(id, unwrapDraftValue(draft), draft as ExamAnswerPayload);
      }
    }
  }, [draftScope, questionIds, queue, savedVersions]);

  return { handleAnswerChange, saveIfDirty, failures, saveStatus: failures.size ? "error" : saveStatus, flushAll };
}
