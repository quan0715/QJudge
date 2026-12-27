import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import type { PageContext, PageContextSegment } from "@/core/types/chatbot.types";
import { buildPageContext } from "@/features/chatbot/utils/pageContext";
import { examStepPath } from "@/features/contest/domain/examLifecycle";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import { useToast } from "@/shared/contexts";
import { useConfirmModal } from "@/shared/ui/modal";
import { useQuestionCarryover } from "../contexts/agentSession";
import type { QuestionField } from "../domain/findings";
import { rebaseEdit, type QuestionEdit } from "../domain/questionForm";
import { isTextField, type Panes } from "./usePanes";
import { useWorkspaceLocation } from "./useWorkspaceLocation";
import { useWorkspacePaper, type WorkspacePaper } from "./useWorkspacePaper";

/** A message or a departure waits this long for an exam that is loading, or for a last save. */
const LOAD_LIMIT_MS = 10_000;

function withinLimit(work: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, LOAD_LIMIT_MS);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const isOf = (examId: string | null) => ({ stored }: QuestionEdit) => stored.contestId === examId;

/** The open editor, for whoever has to know its text is saved first. */
export interface WorkspaceHandle {
  context?(): PageContextSegment;
  /**
   * Rejects when something could not be saved; the message is the reason for the
   * teacher. When nobody asked for it, it leaves a text alone that met another
   * change: `isUnsaved` then stays true.
   */
  flush(isAutomatic?: boolean): Promise<void>;
  /** Goes back to the stored question. */
  discard(): void;
  isUnsaved(): boolean;
  /** Whether the cursor is in one of the fields. */
  isTyping(): boolean;
  focusField(field: QuestionField): void;
}

/** A field to focus once its question is shown; `opener` had the focus before. */
interface Arrival {
  questionId: string;
  field: QuestionField;
  opener: Element | null;
}

/**
 * A dialog that is still fading out gives the focus back to its opener. This
 * takes it again, unless the teacher has done something in the meantime.
 */
function focusPastDialog(opener: Element | null, focus: () => void) {
  focus();
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  document.addEventListener("keydown", stop, { capture: true, signal });
  document.addEventListener("pointerdown", stop, { capture: true, signal });
  opener?.addEventListener(
    "focus",
    () => {
      stop();
      focus();
    },
    { signal },
  );
}

/** Whether the cursor is in a text anywhere on the page. An empty message input keeps the focus after sending. */
function isTextFocused(): boolean {
  const focused = document.activeElement;
  return isTextField(focused) && focused.value !== "";
}

export interface Workspace {
  examId: string | null;
  paper: WorkspacePaper;
  question: ExamQuestion | null;
  /** Question numbers as printed on the paper, by question. */
  labels: ReadonlyMap<string, string>;
  /** This question in the exam editor; null for an exam without a classroom. */
  editorPath: string | null;
  /** These save what is open first, and ask when that fails. */
  open(examId: string, questionId?: string | null): void;
  select(questionId: string, field?: QuestionField): void;
  /** Goes somewhere within the open exam. */
  goWithin(go: () => void): void;
  /** Brings the teacher, who asked for it, to the open exam as it is. */
  reveal(): void;
  close(): void;
  /** Leaves the page, and with it all text that is not saved. */
  leave(go: () => void): void;
  /**
   * What the agent opens. It never asks: it stays away while the teacher types
   * or is about to leave, and when what is open cannot be saved. The
   * conversation then offers the exam. One that is already open is read again
   * in any case.
   */
  show(examId: string, questionId: string | null): void;
  /** Goes somewhere within the open exam under the same conditions as `show`. */
  showQuietly(go: (select: (questionId: string) => void) => void): void;
  /** Whether the teacher is changing one of these questions right now. */
  isEditing(questionIds: readonly string[]): boolean;
  /**
   * Saves what the teacher changed in these questions; rejects with the reason
   * for the teacher. Unless `isAsked`, a text that met another change is a reason.
   */
  saveEdits(questionIds: readonly string[], isAsked: boolean): Promise<void>;
  /** Reads the exam again after somebody else wrote to it. When that fails, it is no longer shown. */
  refresh(): Promise<void>;
  /**
   * Saves what is open; resolves to what goes with the message, rejects with the
   * reason. Also rejects when this page is gone by then; nobody has to be told.
   */
  prepareSend(): Promise<{ pageContext?: PageContext }>;
  confirmProps: ReturnType<typeof useConfirmModal>["modalProps"];
}

type WorkspaceScreen = Pick<Panes, "isWorkspaceShown" | "isInputFocused" | "showWorkspace">;

const ALWAYS_SHOWN: WorkspaceScreen = {
  isWorkspaceShown: () => true,
  isInputFocused: () => false,
  showWorkspace: (target) => target?.focus?.(),
};

/**
 * The exam beside the conversation. `editorRef` is given to its `WorkspacePane`,
 * which `panes` bring on screen for everything that the teacher asks for.
 */
export function useWorkspace(
  editorRef: RefObject<WorkspaceHandle | null>,
  { isWorkspaceShown, isInputFocused, showWorkspace }: WorkspaceScreen = ALWAYS_SHOWN,
): Workspace {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const address = useLocation();
  const location = useWorkspaceLocation();
  const { examId, questionId } = location;
  const paper = useWorkspacePaper(examId);
  const { status, contest, questions } = paper;
  const { confirm, modalProps } = useConfirmModal();
  const carryoverRef = useQuestionCarryover();
  const departureRef = useRef(0);
  /** The teacher's departure that is still being saved or asked about. */
  const pendingRef = useRef<number | null>(null);

  const question = questions.find(({ id }) => id === questionId) ?? questions[0] ?? null;
  const labels = useMemo(
    () => new Map([...buildPaperQuestionLabels(questions)].map(([id, { label }]) => [id, label])),
    [questions],
  );

  const shownId = status === "ready" ? (question?.id ?? null) : null;
  const { select: selectInAddress } = location;
  useEffect(() => {
    if (status === "ready" && shownId !== questionId) selectInAddress(shownId);
  }, [questionId, selectInAddress, shownId, status]);

  const arrivalRef = useRef<Arrival | null>(null);
  useEffect(() => {
    const arrival = arrivalRef.current;
    arrivalRef.current = null;
    if (arrival === null || arrival.questionId !== shownId) return;
    focusPastDialog(arrival.opener, () => editorRef.current?.focusField(arrival.field));
  }, [editorRef, shownId]);

  // What waits for a save or the exam goes on after renders that it has not seen.
  const latest = { address, examId, status, contest, questions, question, labels };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });
  const isGoneRef = useRef(false);
  useLayoutEffect(() => {
    isGoneRef.current = false;
    return () => {
      isGoneRef.current = true;
    };
  }, []);

  /** Text that no editor holds at the moment; it comes back once its question is shown. */
  const waitingText = useCallback(
    (isMeant: (edit: QuestionEdit) => boolean) => [...carryoverRef.current.changes.values()].filter(isMeant),
    [carryoverRef],
  );

  useLayoutEffect(() => {
    const carryover = carryoverRef.current;
    carryover.place = { examId, questionId };
    return () => {
      carryover.place = null;
      // The editor on screen saves its own text, or says that it could not.
      const { status, question } = latestRef.current;
      const editedId = status === "ready" ? question?.id : undefined;
      const tellOfText = () => {
        const { place } = carryover;
        const isLeft = (edit: QuestionEdit) =>
          edit.stored.id !== editedId && (place === null || (place.examId !== examId && isOf(examId)(edit)));
        if (waitingText(isLeft).length === 0) return;
        showToast({ kind: "error", title: t("workspace.notSaved"), subtitle: t("error.unsaved") });
      };
      // Back cannot be stopped. A page that takes this one's place is there by then.
      void Promise.resolve()
        .then(() => carryover.settled)
        .then(tellOfText);
    };
  }, [carryoverRef, examId, questionId, showToast, t, waitingText]);

  // Text of a question that is gone has no place to come back to, and must not hold anything up.
  useLayoutEffect(() => {
    if (status !== "ready") return;
    const gone = waitingText(
      (edit) => isOf(examId)(edit) && !questions.some(({ id }) => id === edit.stored.id),
    );
    if (gone.length === 0) return;
    gone.forEach(({ stored }) => carryoverRef.current.changes.delete(stored.id));
    showToast({ kind: "error", title: t("workspace.notSaved"), subtitle: t("error.questionMissing") });
  }, [carryoverRef, examId, questions, showToast, status, t, waitingText]);

  useEffect(() => {
    const keepPage = (event: BeforeUnloadEvent) => {
      if (editorRef.current?.isUnsaved() || waitingText(() => true).length > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", keepPage);
    return () => window.removeEventListener("beforeunload", keepPage);
  }, [editorRef, waitingText]);

  const isLoading = examId !== null && status === "loading";
  const loadWaitersRef = useRef(new Set<() => void>());
  useEffect(() => {
    if (!isLoading) return;
    const waiters = loadWaitersRef.current;
    // Runs once the exam is shown, closed or gone; its editor is there by then.
    return () => {
      waiters.forEach((proceed) => proceed());
      waiters.clear();
    };
  }, [isLoading]);

  const loaded = () =>
    withinLimit(
      new Promise<void>((resolve) => {
        const { examId, status } = latestRef.current;
        if (isGoneRef.current || examId === null || status !== "loading") return resolve();
        loadWaitersRef.current.add(resolve);
      }),
    );

  /**
   * Waits until text of an editor that went away is back in one. Rejects when
   * it has met another change on the way: the teacher has only just been warned.
   * With `needsExam` it waits for the exam in any case.
   */
  const textReturned = async (isMeant: (edit: QuestionEdit) => boolean, needsExam = false) => {
    const known = waitingText(isMeant).filter(({ isHeld }) => isHeld);
    await carryoverRef.current.settled;
    const returning = waitingText(isMeant);
    if (returning.length > 0 || needsExam) await loaded();
    const { questions } = latestRef.current;
    const hasMet = (edit: QuestionEdit) =>
      (edit.isHeld && !known.some(({ stored }) => stored.id === edit.stored.id)) ||
      questions.some((now) => now.id === edit.stored.id && rebaseEdit(edit, now).conflict);
    // What still waits belongs to a question that is not on screen; nothing saves that.
    const isBack = ({ stored }: QuestionEdit) => !carryoverRef.current.changes.has(stored.id);
    if (returning.some((edit) => isBack(edit) && hasMet(edit))) throw new Error(t("error.conflict"));
  };

  /** `isLeft` tells which text would be out of reach afterwards, beside what is in the editor. */
  const leave = async (go: () => void, isLeft: (edit: QuestionEdit) => boolean) => {
    departureRef.current += 1;
    const departure = departureRef.current;
    pendingRef.current = departure;
    // Another click while this one waits for the save replaces it.
    const replaced = () => departure !== departureRef.current || isGoneRef.current;
    try {
      try {
        const isWaiting = () => waitingText(isLeft).length > 0;
        if (isWaiting()) await withinLimit(textReturned(isLeft));
        await editorRef.current?.flush();
        if (isWaiting()) throw new Error(t("error.unsaved"));
      } catch (reason) {
        if (replaced()) return;
        const discarding = await confirm({
          title: t("workspace.discardTitle"),
          body: (reason as Error).message,
          confirmLabel: t("workspace.discard"),
          cancelLabel: t("workspace.keepEditing"),
          danger: true,
        });
        if (replaced()) return;
        const left = waitingText(isLeft);
        if (!discarding) {
          // To the text, which can be in another question or exam.
          if (left.length > 0 && !editorRef.current?.isUnsaved()) {
            location.open(left[0].stored.contestId, left[0].stored.id);
          }
          showWorkspace();
          return;
        }
        editorRef.current?.discard();
        left.forEach(({ stored }) => carryoverRef.current.changes.delete(stored.id));
      }
      if (!replaced()) go();
    } finally {
      if (pendingRef.current === departure) pendingRef.current = null;
    }
  };
  /**
   * For a way that may take a while. Someone who was there and has gone back to
   * the conversation stays there, and so does someone who has begun to write.
   */
  const wayThere = (): Panes["showWorkspace"] => {
    if (isWorkspaceShown()) return () => undefined;
    const wasInInput = isInputFocused();
    return (target) => {
      if (wasInInput || !isInputFocused()) showWorkspace(target);
    };
  };
  /** Within the open exam, text that waits stays where it is. */
  const goWithin = (go: () => void) => {
    const reveal = wayThere();
    void leave(
      () => {
        reveal();
        go();
      },
      () => false,
    );
  };

  const select = (nextQuestionId: string, field?: QuestionField) => {
    if (nextQuestionId === shownId) {
      departureRef.current += 1;
      showWorkspace({ focus: field && (() => editorRef.current?.focusField(field)) });
      return;
    }
    const opener = document.activeElement;
    goWithin(() => {
      arrivalRef.current = field ? { questionId: nextQuestionId, field, opener } : null;
      location.select(nextQuestionId);
    });
  };

  const prepareSend = async () => {
    // Back closes an exam without waiting for its last save, and an exam that is
    // loading may bring back unsaved edits.
    await textReturned((edit) => isOf(latestRef.current.examId)(edit), true);
    await editorRef.current?.flush();
    // The message is still in the input of the page that took this one's place.
    if (isGoneRef.current) throw new Error("The page was replaced");
    const { address, examId, status, contest, question, labels } = latestRef.current;
    const [unsaved] = waitingText(isOf(examId));
    if (unsaved) {
      const label = labels.get(unsaved.stored.id);
      const reason = t("error.unsaved");
      throw new Error(
        label === undefined
          ? reason
          : t("review.reason", { questions: t("workspace.question", { label }), reason }),
      );
    }
    const scope = editorRef.current?.context?.();
    if (scope) return { pageContext: buildPageContext(address, [scope]) };
    if (!examId || status !== "ready" || !contest) return {};
    const segments: PageContextSegment[] = [
      { type: "contest", label: contest.name, ids: { contest_id: examId } },
    ];
    if (question) {
      segments.push({
        type: "problem",
        label: t("workspace.question", { label: labels.get(question.id) }),
        ids: { question_id: question.id },
      });
    }
    return { pageContext: buildPageContext(address, segments) };
  };

  /** Returns the way to go on, which does so unless the teacher has started something. */
  const departQuietly = () => {
    // Replaces what the agent showed before, but nothing that the teacher has started.
    const departure = pendingRef.current === null ? ++departureRef.current : null;
    const mayGo = () =>
      departure === departureRef.current &&
      !isGoneRef.current &&
      latestRef.current.examId === examId &&
      !editorRef.current?.isTyping() &&
      !isTextFocused();
    /** `isLeft` as for `leave`; nothing is within the open exam. */
    return async (go: () => void, isLeft: (edit: QuestionEdit) => boolean = () => false) => {
      if (!mayGo()) return;
      // An editor that is gone may still be saving.
      if (waitingText(isLeft).length > 0) await carryoverRef.current.settled;
      try {
        await editorRef.current?.flush(true);
      } catch {
        return;
      }
      if (mayGo() && !editorRef.current?.isUnsaved() && waitingText(isLeft).length === 0) go();
    };
  };

  const show = async (nextExamId: string, nextQuestionId: string | null) => {
    const goOn = departQuietly();
    if (nextExamId !== examId) return goOn(() => location.open(nextExamId, nextQuestionId), isOf(examId));
    const { questions: current } = await paper.reload().catch(() => ({ questions }));
    if (nextQuestionId === latestRef.current.question?.id || editorRef.current?.isUnsaved()) return;
    if (nextQuestionId === null || !current.some(({ id }) => id === nextQuestionId)) return;
    return goOn(() => location.select(nextQuestionId));
  };

  const isShown = (questionIds: readonly string[]) => {
    const { question } = latestRef.current;
    return question !== null && questionIds.includes(question.id);
  };

  const saveEdits = async (questionIds: readonly string[], isAsked: boolean) => {
    await carryoverRef.current.settled;
    if (isShown(questionIds)) {
      const shown = latestRef.current.question;
      try {
        await editorRef.current?.flush(!isAsked);
        if (!isAsked && editorRef.current?.isUnsaved()) throw new Error(t("error.unsaved"));
      } catch (reason) {
        const { questions: current } = await paper.reload().catch(() => ({ questions }));
        // Text of a question that is gone cannot be saved, whatever the teacher does.
        if (current.some(({ id }) => id === shown?.id)) throw reason;
      }
    }
    // Left behind by an editor that could not save them. Opening the question brings them back.
    if (questionIds.some((id) => carryoverRef.current.changes.has(id))) throw new Error(t("error.unsaved"));
  };

  const refresh = async () => {
    const editor = editorRef.current;
    // A new form closes the text being edited. One with changes takes over the
    // new question by itself, and is only saved with what the teacher changed.
    const isInUse = editor?.isTyping() || editor?.isUnsaved();
    await paper.refresh({ keepForm: isInUse ? (question?.id ?? null) : null });
  };

  const editItem = question ? `?${new URLSearchParams({ edit_item: question.id })}` : "";
  return {
    examId,
    paper,
    question,
    labels,
    editorPath: contest?.boundClassroomId
      ? examStepPath(contest.boundClassroomId, contest.id, "compose") + editItem
      : null,
    open: (nextExamId, nextQuestionId) => {
      const reveal = wayThere();
      void leave(
        () => {
          reveal({ examId: nextExamId });
          location.open(nextExamId, nextQuestionId);
        },
        nextExamId === examId ? () => false : isOf(examId),
      );
    },
    select,
    goWithin,
    reveal: () => showWorkspace(),
    close: () => void leave(location.close, isOf(examId)),
    leave: (go) => void leave(go, () => true),
    show: (nextExamId, nextQuestionId) => void show(nextExamId, nextQuestionId),
    showQuietly: (go) => void departQuietly()(() => go(location.select)),
    isEditing: (questionIds) =>
      isShown(questionIds) && editorRef.current !== null && editorRef.current.isTyping(),
    saveEdits,
    refresh,
    prepareSend,
    confirmProps: modalProps,
  };
}
