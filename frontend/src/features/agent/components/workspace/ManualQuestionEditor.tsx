import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import type { ExamQuestion, ExamQuestionGroup } from "@/core/entities/contest.entity";
import {
  getQuestionValidationError,
  toFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { classifyLockedQuestionSave } from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { EditSaveStatus } from "@/features/contest/components/questionWorkbench/EditSaveStatus";
import { LockedSavePanel } from "@/features/contest/screens/settings/workbench/edit/LockedSavePanel";
import type { OpenFinding } from "../../domain/findings";
import { asSaved, isValidScore } from "../../domain/proposals";
import { useQuestionEditing } from "../../hooks/useQuestionEditing";
import type { WorkspaceHandle } from "../../hooks/useWorkspace";
import type { WorkspacePaper } from "../../hooks/useWorkspacePaper";
import { QuestionFields } from "./QuestionFields";
import { SharedText } from "./SharedText";
import { focusQuestionField, isTypingIn } from "./questionFocus";
import styles from "./Workspace.module.scss";

interface ManualQuestionEditorProps extends Pick<WorkspacePaper, "reload" | "mustRead" | "showSaved"> {
  contestId: string;
  question: ExamQuestion;
  /** The group this question belongs to. */
  group?: ExamQuestionGroup;
  /** Students have answered this exam. */
  locked: boolean;
  /** This is not what the server holds any longer: it can be read, but not changed. */
  outdated: boolean;
  /** How many answers a change of this question touches; undefined until known. */
  answerCounts?: { total: number; graded: number };
  /** What needs attention in this question. */
  findings: readonly OpenFinding[];
  onGradesChanged(): void;
  /** Whether there is text that only the teacher can get saved. */
  onNeedsTeacher?(isNeeded: boolean): void;
  /** The way to the exam editor, or null. */
  documentEditor: ReactNode;
  ref: Ref<WorkspaceHandle>;
}

/** Edits one question by hand. Remount it (by key) for another question. */
export function ManualQuestionEditor({
  contestId,
  question,
  group,
  locked,
  outdated,
  answerCounts,
  findings,
  reload,
  mustRead,
  showSaved,
  onGradesChanged,
  onNeedsTeacher,
  documentEditor,
  ref,
}: ManualQuestionEditorProps) {
  const { t } = useTranslation("agent");
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const { stored, form, setForm, status, saving, needsTeacher, saveLocked, flush, discard, isUnsaved } =
    useQuestionEditing({
      contestId,
      question,
      locked,
      reload,
      mustRead,
      showSaved,
    });
  useLayoutEffect(() => {
    if (!needsTeacher) return;
    onNeedsTeacher?.(true);
    return () => onNeedsTeacher?.(false);
  }, [needsTeacher, onNeedsTeacher]);
  useImperativeHandle(ref, () => ({
    flush,
    discard,
    isUnsaved,
    isTyping: () => fieldsRef.current !== null && isTypingIn(fieldsRef.current),
    focusField: (field) => {
      if (fieldsRef.current) focusQuestionField(fieldsRef.current, field);
    },
  }));
  const answerError = getQuestionValidationError(form, { requireScore: false });
  const impact = classifyLockedQuestionSave(asSaved(toFormState(stored)), asSaved(form), answerCounts ?? null);

  return (
    <>
      <div className={styles.scroll}>
        {group && <SharedText group={group} />}
        <QuestionFields
          ref={fieldsRef}
          form={form}
          onChange={setForm}
          locked={locked}
          lockedOptionCount={stored.options.length}
          allowEmptyAnswer={!locked}
          errors={{
            score: isValidScore(form.score) ? undefined : t("error.invalidScore"),
            answer: answerError ? t(`error.${answerError}`) : undefined,
          }}
          findings={findings}
          documentEditor={documentEditor}
          disabled={outdated}
          status={<EditSaveStatus status={status} />}
        />
      </div>
      {locked && impact.kind !== "no-op" && (
        <div className={styles.footer}>
          <LockedSavePanel
            impact={impact}
            saving={saving}
            onCancel={discard}
            onSave={async (action) => {
              if ((await saveLocked(action)) && action && action !== "keep") onGradesChanged();
            }}
          />
        </div>
      )}
    </>
  );
}
