import styles from "./CodingCompose.module.scss";
import { DomainEditor } from "@/features/contest/components/assessmentDomains/DomainEditor";
import React from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import { QuestionEditorFrame } from "@/features/contest/components/questionWorkbench/QuestionEditorFrame";
import { useContestTranslations } from "@/features/contest/components/translations/ContestTranslations";
import { QuestionTranslationTab } from "@/features/contest/components/translations/QuestionTranslationTab";
import { QuestionScoreInput } from "@/features/contest/components/questionWorkbench/QuestionScoreInput";
import BasicInfoSection from "@/features/problems/components/edit/problemForm/sections/BasicInfoSection";
import LanguageConfigSection from "@/features/problems/components/edit/problemForm/sections/LanguageConfigSection";
import TestCasesSection from "@/features/problems/components/edit/problemForm/sections/TestCasesSection";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { SaveToBankModal } from "@/features/question-banks/components/SaveToBankModal";
import { Tag } from "@/shared/ui/kit";
import { EditSaveStatus } from "@/features/contest/components/questionWorkbench/EditSaveStatus";
import CodingContentTab from "./CodingContentTab";
import CodingTitleField from "./CodingTitleField";
import type { ToolbarSaveStatus } from "./hooks/useToolbarSaveStatus";
import { isContestProblemLinkedToBank } from "./codingContestProblemBank";
import { CODING_PROBLEM_DIFFICULTY_TAG } from "./codingProblemDifficultyDisplay";

interface EditorBaseProps {
  contestId?: string;
  orderLabel: string;
  score?: number;
  difficulty?: string;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?: (direction: "prev" | "next") => void;
  onScoreChange?: (score: number) => Promise<void>;
  onSaveToBankSuccess?: () => void;
  onDelete?: (discardPending: () => void) => Promise<void>;
  onDuplicate?: () => void | Promise<void>;
  /** Saves the question list made (moves, scores), shown with the problem's own saves. */
  listSaveStatus?: ToolbarSaveStatus;
}

type CodingProblemTabbedEditorProps = EditorBaseProps & (
  | {
      bank: { preview: React.ReactNode; close: React.ReactNode };
      problemId?: never;
      contestProblemId?: never;
      contestBinding?: never;
      onScoreChange?: never;
    }
  | {
      bank?: never;
      problemId: string;
      contestProblemId: string;
      contestBinding: Pick<ContestProblemSummary, "sourceBank" | "sourceMode">;
    }
);

const DIFFICULTY_TONE: Record<string, "success" | "accent" | "danger" | "neutral"> = {
  easy: "success",
  medium: "accent",
  hard: "danger",
};

const SAVE_STATUS_PRIORITY: ToolbarSaveStatus[] = ["saving", "error", "saved"];

/** The problem's field saves and the list's saves share one status; the more urgent wins. */
const mergeSaveStatus = (...statuses: Array<ToolbarSaveStatus | undefined>): ToolbarSaveStatus =>
  SAVE_STATUS_PRIORITY.find((status) => statuses.includes(status)) ?? "idle";

const CodingProblemTabbedEditor: React.FC<CodingProblemTabbedEditorProps> = ({
  contestId,
  contestProblemId,
  orderLabel,
  score,
  difficulty,
  contestBinding,
  bank,
  problemId,
  prevLabel,
  nextLabel,
  onNavigate,
  onScoreChange,
  onSaveToBankSuccess,
  onDelete,
  onDuplicate,
  listSaveStatus,
}) => {
  const { t } = useTranslation("contest");
  const { control } = useFormContext<ProblemFormSchema>();
  const titleLive = useWatch({ control, name: "title" });
  const { autoSave } = useProblemEdit();
  const translations = useContestTranslations();
  const [saveToBankOpen, setSaveToBankOpen] = React.useState(false);

  const diffMeta = difficulty ? CODING_PROBLEM_DIFFICULTY_TAG[difficulty] : undefined;
  const diffTone = difficulty ? (DIFFICULTY_TONE[difficulty] ?? "neutral") : "neutral";
  const inBank = contestBinding && isContestProblemLinkedToBank(contestBinding);
  const titleShown =
    (typeof titleLive === "string" && titleLive.trim()) ||
    t("examEditor.codingProblemUntitled", "未定標題的程式題");

  return (
    <>
      <QuestionEditorFrame
        label={`${orderLabel}.`}
        title={<CodingTitleField />}
        badges={
          <>
            {diffMeta && <span className={styles.difficulty}><Tag tone={diffTone}>{diffMeta.label}</Tag></span>}
            {contestBinding?.sourceBank && <Tag tone="neutral">{contestBinding.sourceBank.name}</Tag>}
          </>
        }
        status={
          <EditSaveStatus
            status={mergeSaveStatus(autoSave.globalStatus, listSaveStatus)}
          />
        }
        trailingAction={bank?.close}
        onSaveToBank={!problemId || bank || contestBinding?.sourceBank ? undefined : () => setSaveToBankOpen(true)}
        saveToBankDisabledReason={
          inBank ? t("examEditor.saveToBankAlreadyInBank", "此題已收錄至題庫") : undefined
        }
        onDuplicate={onDuplicate ? () => void onDuplicate() : undefined}
        onDelete={onDelete ? () => void onDelete(autoSave.discardPending) : undefined}
        score={
          onScoreChange ? (
            <QuestionScoreInput
              id={`coding-score-${contestProblemId}`}
              value={score ?? 100}
              integerOnly
              onCommit={onScoreChange}
            />
          ) : undefined
        }
        tabs={[
          ...(contestId && contestProblemId ? [{ id: "domains" as const, content: <DomainEditor key={contestProblemId} contestId={contestId} questionId={contestProblemId} /> }] : []),
          { id: "content", content: <CodingContentTab /> },
          ...(translations && contestProblemId ? [{ id: "translation" as const, content: <QuestionTranslationTab key={contestProblemId} questionId={contestProblemId} /> }] : []),
          { id: "grading", label: bank ? t("common:questionBank.testCases", "測試資料") : undefined, content: <TestCasesSection /> },
          {
            id: "settings",
            content: (
              <>
                <BasicInfoSection hideContentFields showTags={!bank} />
                <LanguageConfigSection />
              </>
            ),
          },
          ...(bank ? [{ id: "preview" as const, content: bank.preview }] : []),
        ]}
        prevLabel={prevLabel}
        nextLabel={nextLabel}
        onNavigate={onNavigate}
      />
      {problemId && !bank && <SaveToBankModal
        open={saveToBankOpen}
        onClose={() => setSaveToBankOpen(false)}
        sourceType="problem"
        sourceId={problemId}
        sourceTitle={titleShown}
        onSaved={onSaveToBankSuccess}
      />}
    </>
  );
};

export default CodingProblemTabbedEditor;
