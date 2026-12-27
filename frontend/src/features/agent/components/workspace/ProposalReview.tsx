import { useImperativeHandle, useRef, type Ref } from "react";
import { useTranslation } from "react-i18next";
import type { ExamQuestionGroup } from "@/core/entities/contest.entity";
import { toFormState } from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { StatusIndicator, TrashCan } from "@/shared/ui/kit";
import type { OpenFinding } from "../../domain/findings";
import { requiredGradesActions, type ProposalBlock, type ProposalError } from "../../domain/proposals";
import type { ReviewItem, ReviewNavigation } from "../../hooks/useReviewNavigation";
import type { WorkspaceHandle } from "../../hooks/useWorkspace";
import { GradesActionChoice } from "./GradesActionChoice";
import { ProposalBar } from "./ProposalBar";
import { QuestionFields } from "./QuestionFields";
import { SharedText } from "./SharedText";
import { focusQuestionField, isTypingIn } from "./questionFocus";
import styles from "./Workspace.module.scss";

interface ProposalReviewProps {
  item: ReviewItem;
  navigation: ReviewNavigation;
  group?: ExamQuestionGroup;
  /** Students have answered this exam. */
  answered: boolean;
  answerCounts?: { total: number; graded: number };
  findings: readonly OpenFinding[];
  ref: Ref<WorkspaceHandle>;
}

/** Errors that belong to a field; the others are about the whole change. */
const ERROR_BLOCKS: Partial<Record<ProposalError, ProposalBlock>> = {
  invalidScore: "score",
  promptRequired: "prompt",
  minOptions: "answer",
  blankOption: "answer",
  answerRequired: "answer",
};

/** One change the agent wants to make, as the question would be with it. Nothing here saves by itself. */
export function ProposalReview({
  item,
  navigation,
  group,
  answered,
  answerCounts,
  findings,
  ref,
}: ProposalReviewProps) {
  const { t } = useTranslation("agent");
  const { review } = navigation;
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  // The text lives in the review and not in this view, so there is nothing to save or to lose.
  useImperativeHandle(ref, () => ({
    flush: async () => {},
    discard: () => {},
    isUnsaved: () => false,
    isTyping: () => fieldsRef.current !== null && isTypingIn(fieldsRef.current),
    focusField: (field) => {
      if (fieldsRef.current) focusQuestionField(fieldsRef.current, field);
    },
  }));

  const { key, kind } = item.proposal;
  const { form, skipped, gradesAction } = review.drafts[key];
  const original = review.originals[key];
  const error = review.errors[key];
  const errorBlock = error && ERROR_BLOCKS[error];
  const isBusy = review.submitting || review.applying;
  const isDeletion = kind === "delete";
  const gradesActions = original && !isDeletion ? requiredGradesActions(original, form, answered) : [];

  return (
    <>
      <div className={styles.scroll}>
        {group && <SharedText group={group} />}
        <QuestionFields
          ref={fieldsRef}
          form={form}
          onChange={(update) => review.setForm(key, update)}
          original={original && !isDeletion ? toFormState(original) : undefined}
          locked={answered && original !== null}
          lockedOptionCount={original?.options.length}
          allowEmptyAnswer={false}
          errors={errorBlock ? { [errorBlock]: t(`error.${error}`) } : undefined}
          findings={findings}
          skipped={skipped}
          onToggleSkipped={original && !isDeletion ? (block) => review.toggleBlock(key, block) : undefined}
          disabled={isBusy || isDeletion || error === "questionMissing"}
          status={
            isDeletion && (
              <StatusIndicator tone="danger" icon={TrashCan}>
                {t("review.willBeDeleted")}
              </StatusIndicator>
            )
          }
        />
      </div>
      <div className={styles.footer}>
        {gradesActions.length > 0 && (
          <GradesActionChoice
            options={gradesActions}
            value={gradesAction}
            answerCounts={answerCounts}
            disabled={isBusy}
            onChange={(action) => review.setGradesAction(key, action)}
          />
        )}
        <ProposalBar item={item} navigation={navigation} />
      </div>
    </>
  );
}
