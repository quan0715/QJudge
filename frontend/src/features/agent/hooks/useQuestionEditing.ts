import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import {
  getQuestionValidationError,
  toFormState,
  type QuestionFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { useToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import type { ExistingGradesAction } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { updateExamPaperBlock } from "@/infrastructure/api/repositories";
import { useToast } from "@/shared/contexts";
import { useQuestionCarryover } from "../contexts/agentSession";
import { isValidScore } from "../domain/proposals";
import {
  fieldsToSave,
  isUnsaved,
  rebaseEdit,
  withSaved,
  type QuestionEdit,
  type QuestionFields,
} from "../domain/questionForm";
import { saveProblem } from "../domain/saveProblem";
import type { WorkspacePaper } from "./useWorkspacePaper";

const AUTOSAVE_DELAY_MS = 1000;

interface QuestionEditingOptions extends Pick<WorkspacePaper, "reload" | "mustRead" | "showSaved"> {
  contestId: string;
  question: ExamQuestion;
  /** Students have answered: nothing is saved but through `saveLocked`. */
  locked: boolean;
}

/** Exactly what the teacher agreed to save in an exam with answers. */
interface Approved {
  fields: QuestionFields;
  action?: ExistingGradesAction;
}

const formProblem = (form: QuestionFormState) =>
  isValidScore(form.score) ? getQuestionValidationError(form, { requireScore: true }) : "invalidScore";

/**
 * Edits one question. `edit` is all there is to know: the question as the
 * server holds it and the form on screen; whatever differs is unsaved.
 * Saves run one after the other, each on what the one before left behind.
 */
export function useQuestionEditing({
  contestId,
  question,
  locked,
  reload,
  mustRead,
  showSaved,
}: QuestionEditingOptions) {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { status, track } = useToolbarSaveStatus();
  const carryoverRef = useQuestionCarryover();
  const [saving, setSaving] = useState(false);
  /** The last text that could not be saved. */
  const [refusedForm, setRefusedForm] = useState<QuestionFormState | null>(null);

  const [edit, setEdit] = useState<QuestionEdit>(() => ({ stored: question, form: toFormState(question) }));
  /** The same, for saves and exits that cannot wait for a render. */
  const editRef = useRef(edit);
  const update = (next: QuestionEdit) => {
    editRef.current = next;
    setEdit(next);
  };
  const moveTo = (base: QuestionEdit, stored: ExamQuestion) => {
    const { edit: rebased, conflict } = rebaseEdit(base, stored);
    const next = conflict || (base.isHeld && !rebased.isHeld) ? { ...rebased, isHeld: true } : rebased;
    if (next !== editRef.current) update(next);
    if (conflict) showToast({ kind: "warning", title: t("error.conflict") });
  };
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * Somebody else wrote to the exam: nothing is saved on top of a question that
   * nobody has seen. Resolves to whether students have answered by now.
   */
  const catchUp = async () => {
    // The paper that arrives can move the edit on before this does.
    const base = editRef.current;
    const { questions, answered } = await reload();
    const now = questions.find(({ id }) => id === question.id);
    if (!now) throw new Error("questionMissing");
    const { conflict } = rebaseEdit(base, now);
    moveTo(editRef.current, now);
    if (conflict) throw new Error("conflict");
    return answered;
  };

  const send = async (approved?: Approved, isAutomatic = false) => {
    if (!approved && !isUnsaved(editRef.current)) return;
    // It may have waited for an earlier save, and met another change meanwhile.
    if (isAutomatic && editRef.current.isHeld) return;
    const answered = mustRead() ? await catchUp() : locked;
    const fields = approved?.fields ?? fieldsToSave(editRef.current, answered);
    if (Object.keys(fields).length === 0) return;
    if (!approved) {
      const problem = formProblem(editRef.current.form) ?? (answered ? "unsaved" : null);
      if (problem) throw new Error(problem);
    }
    try {
      const block = await track(() =>
        updateExamPaperBlock(contestId, question.id, {
          kind: "question",
          question: { ...fields, ...(approved?.action && { existing_grades_action: approved.action }) },
        }),
      );
      if (block.kind !== "question") throw new Error("The server did not return the question");
      moveTo(withSaved(editRef.current, fields), block.question);
      showSaved(block.question);
    } finally {
      // Others may have changed the paper, or students may have started. The
      // question is saved or not either way, so a failure here says nothing.
      await reload().catch(() => undefined);
    }
  };

  const save = (approved?: Approved, isAutomatic = false) => {
    const saved = queueRef.current.then(() => send(approved, isAutomatic));
    queueRef.current = saved.catch(() => undefined);
    return saved.catch((error: unknown) => {
      setRefusedForm(editRef.current.form);
      const problem = saveProblem(error);
      throw new Error("message" in problem ? problem.message : t(`error.${problem.code}`), { cause: error });
    });
  };

  const showNotSaved = (reason: Error, isLost = false) => {
    // Has been said already, when the question arrived, but not that the text is gone.
    if (!isLost && (reason.cause as Error | undefined)?.message === "conflict") return;
    showToast({ kind: "error", title: t("workspace.notSaved"), subtitle: reason.message });
  };

  const saveLocked = async (action?: ExistingGradesAction) => {
    const problem = formProblem(editRef.current.form);
    if (problem) {
      showNotSaved(new Error(t(`error.${problem}`)));
      return false;
    }
    setSaving(true);
    try {
      await save({ fields: fieldsToSave(editRef.current, true), action });
      return true;
    } catch (reason) {
      showNotSaved(reason as Error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    const { stored } = editRef.current;
    update({ stored, form: toFormState(stored) });
  };

  const latest = { save, showNotSaved, moveTo };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  // Follows the paper. The first time, goes on with what the last editor of this question left unsaved.
  useLayoutEffect(() => {
    const { changes } = carryoverRef.current;
    const left = changes.get(question.id);
    changes.delete(question.id);
    latestRef.current.moveTo(left ?? editRef.current, question);
  }, [carryoverRef, question]);

  const { id } = question;
  useLayoutEffect(() => {
    const carryover = carryoverRef.current;
    // An editor that went away may still be saving this question.
    queueRef.current = carryover.settled;
    return () => {
      const left = editRef.current;
      const wasUnsaved = isUnsaved(left);
      if (wasUnsaved) carryover.changes.set(id, left);
      const stillWaiting = () => carryover.changes.get(id) === left;
      /** Only the teacher goes away from this address; a reload puts another editor in this one's place. */
      const isStillOpen = () => carryover.place?.examId === contestId && carryover.place.questionId === id;
      // The page that takes this one's place is there once this render is through.
      // By then another editor may have the text, or the question may be gone.
      const isTaken = () => wasUnsaved && !stillWaiting();
      /** The whole page went away with this editor. One that goes later tells of the text itself. */
      let isPageGone = false;
      const saved = Promise.resolve()
        .then(() => {
          isPageGone = carryover.place === null;
          // What was changed back during a save is only unsaved once that is through.
          return isTaken() ? queueRef.current : latestRef.current.save(undefined, isStillOpen());
        })
        .then(
          () => {
            if (!stillWaiting()) return;
            const rest = editRef.current;
            if (rest.isHeld && isUnsaved(rest)) carryover.changes.set(id, rest);
            else carryover.changes.delete(id);
          },
          (reason: Error) => {
            // Dropped meanwhile, which the teacher knows.
            if (isTaken()) return;
            // An earlier save may have moved the edit on.
            if (stillWaiting()) carryover.changes.set(id, editRef.current);
            latestRef.current.showNotSaved(reason, isPageGone);
          },
        );
      carryover.settled = Promise.all([carryover.settled, saved]).then(() => undefined);
    };
  }, [carryoverRef, contestId, id]);

  const unsaved = isUnsaved(edit);
  const canAutosave = !locked && unsaved && !edit.isHeld && formProblem(edit.form) === null;
  /** Nothing saves this text unless the teacher does something. */
  const needsTeacher = unsaved && !saving && (!canAutosave || refusedForm === edit.form);
  useEffect(() => {
    if (!canAutosave) return;
    const timer = setTimeout(() => {
      void latestRef.current.save(undefined, true).catch(latestRef.current.showNotSaved);
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [canAutosave, edit.form]);

  return {
    ...edit,
    setForm: (change: (prev: QuestionFormState) => QuestionFormState) =>
      update({ stored: editRef.current.stored, form: change(editRef.current.form) }),
    status: status === "error" && !unsaved ? ("idle" as const) : status,
    saving,
    needsTeacher,
    saveLocked,
    /** Rejects when something could not be saved; the message is the reason for the teacher. */
    flush: (isAutomatic = false) => {
      const isKnown = isAutomatic || editRef.current.isHeld;
      // The save before this one can bring a change that the teacher has not seen.
      queueRef.current = queueRef.current.then(() => {
        if (!isKnown && editRef.current.isHeld) throw new Error("conflict");
      });
      return save(undefined, isAutomatic);
    },
    discard,
    isUnsaved: () => isUnsaved(editRef.current),
  };
}
