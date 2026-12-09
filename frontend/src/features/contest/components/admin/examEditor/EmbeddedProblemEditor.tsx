import React, { useEffect, useMemo } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import { ProblemEditProvider } from "@/features/problems/contexts/ProblemEditContext";
import { problemDetailToFormSchema } from "@/features/problems/forms/problemFormAdapters";
import {
  DEFAULT_PROBLEM_FORM_VALUES,
  type ProblemFormSchema,
} from "@/features/problems/forms/problemFormSchema";
import { problemFormSchema } from "@/features/problems/forms/problemFormValidation";
import { getContestProblem } from "@/infrastructure/api/repositories/contestProblems.repository";
import { MarkdownEditorProvider } from "@/shared/ui/markdown/markdownEditor";
import styles from "./CodingCompose.module.scss";
import type { ToolbarSaveStatus } from "./hooks/useToolbarSaveStatus";
import CodingProblemTabbedEditor from "./CodingProblemTabbedEditor";

interface EmbeddedProblemEditorProps {
  contestProblemId: string;
  contestId: string;
  orderLabel: string;
  contestBinding: Pick<ContestProblemSummary, "sourceBank" | "sourceMode">;
  score?: number;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?: (direction: "prev" | "next") => void;
  onScoreChange?: (score: number) => Promise<void>;
  /** Deletes the problem; call discardPending once confirmed so unsent edits are not saved to it. */
  onDelete?: (discardPending: () => void) => Promise<void>;
  onDuplicate?: () => void | Promise<void>;
  onSaveToBankSuccess?: () => void | Promise<void>;
  listSaveStatus?: ToolbarSaveStatus;
}

const EmbeddedProblemEditor: React.FC<EmbeddedProblemEditorProps> = ({
  contestProblemId,
  contestId,
  orderLabel,
  contestBinding,
  score,
  prevLabel,
  nextLabel,
  onNavigate,
  onScoreChange,
  onDelete,
  onDuplicate,
  onSaveToBankSuccess,
  listSaveStatus,
}) => {
  const { t } = useTranslation("contest");

  const methods = useForm<ProblemFormSchema>({
    defaultValues: DEFAULT_PROBLEM_FORM_VALUES,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(problemFormSchema) as any,
    mode: "onBlur",
  });

  const { reset } = methods;

  const {
    data: problem,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["contestProblemEditor", contestId, contestProblemId],
    queryFn: async () => {
      const data = await getContestProblem(contestId, contestProblemId);
      return data || null;
    },
    enabled: !!contestId && !!contestProblemId,
    staleTime: 1000 * 60,
  });

  const formSchema = useMemo(
    () => problemDetailToFormSchema(problem),
    [problem],
  );

  useEffect(() => {
    if (!formSchema) return;
    reset(formSchema, { keepDefaultValues: false });
  }, [formSchema, reset]);

  if (isLoading) {
    return (
      <div className={styles.loadingWrap} role="status">
        {t("common.saving", "載入中...")}
      </div>
    );
  }

  if (error || !problem) {
    return null;
  }

  return (
    <MarkdownEditorProvider>
      <FormProvider {...methods}>
        <ProblemEditProvider contestId={contestId} contestProblemId={contestProblemId}>
          <CodingProblemTabbedEditor
            contestProblemId={contestProblemId}
            orderLabel={orderLabel}
            score={score}
            difficulty={problem.difficulty}
            prevLabel={prevLabel}
            nextLabel={nextLabel}
            onNavigate={onNavigate}
            onScoreChange={onScoreChange}
            contestBinding={contestBinding}
            problemId={problem.id}
            onSaveToBankSuccess={() => void onSaveToBankSuccess?.()}
            onDelete={onDelete}
            onDuplicate={onDuplicate}
            listSaveStatus={listSaveStatus}
          />
        </ProblemEditProvider>
      </FormProvider>
    </MarkdownEditorProvider>
  );
};

export default EmbeddedProblemEditor;
