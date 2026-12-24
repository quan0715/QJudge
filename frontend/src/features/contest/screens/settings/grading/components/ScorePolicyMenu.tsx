/**
 * ScorePolicyMenu — overflow menu for setting a question's score policy.
 * Renders as a small icon button with options: 不計分 / 送分 / 配分重分配 / 恢復正常計分.
 *
 * A before/after score distribution preview is shown before committing any policy change.
 */
import { useState, useCallback } from "react";
import { Menu, type MenuItem } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import type { ExamQuestionScorePolicy } from "@/core/entities/contest.entity";
import { setExamQuestionScorePolicy } from "@/infrastructure/api/repositories/examQuestions.repository";
import type { GradingAnswerRow, QuestionProgress } from "../gradingTypes";
import { simulateScoreImpact, type ScoreImpactResult } from "../scorePolicyImpact.utils";
import RedistributeTargetModal from "./RedistributeTargetModal";
import ScorePolicyImpactDialog from "./ScorePolicyImpactDialog";

export interface ScorePolicyMenuImpactContext {
  questions: QuestionProgress[];
  studentIds: string[];
  answersByStudent: Map<string, GradingAnswerRow[]>;
}

interface ScorePolicyMenuProps {
  questionId: string;
  questionIndex: number;
  questionLabel?: string;
  currentPolicy: ExamQuestionScorePolicy;
  /** All questions in the exam for redistribute target selection */
  allQuestions?: Array<{ id: string; questionLabel?: string; order: number; prompt: string; score: number; questionType?: string; scorePolicy?: string }>;
  onPolicyChanged?: () => void;
  impactContext: ScorePolicyMenuImpactContext;
  /** Called when the overflow menu opens — use to trigger lazy data loading */
  onMenuOpen?: () => void;
  /** The caller's own commands, shown before and after the policies in this one menu. */
  leadingItems?: readonly MenuItem[];
  trailingItems?: readonly MenuItem[];
  /** Menu name when it holds more than policies. */
  menuLabel?: string;
}

export default function ScorePolicyMenu({
  questionId,
  questionIndex,
  questionLabel,
  currentPolicy,
  allQuestions = [],
  onPolicyChanged,
  impactContext,
  onMenuOpen,
  leadingItems = [],
  trailingItems = [],
  menuLabel,
}: ScorePolicyMenuProps) {
  const { t } = useTranslation("contest");
  const { contestId } = useParams<{ contestId: string }>();

  const [submitting, setSubmitting] = useState(false);

  // ── Redistribute target selection modal ────────────────────────────────
  const [redistributeModalOpen, setRedistributeModalOpen] = useState(false);
  const [redistributeModalKey, setRedistributeModalKey] = useState(0);
  const [pendingRedistributeTargetIds, setPendingRedistributeTargetIds] = useState<string[]>([]);

  // ── Impact preview dialog ──────────────────────────────────────────────
  const [impactOpen, setImpactOpen] = useState(false);
  const [impactPolicy, setImpactPolicy] = useState<ExamQuestionScorePolicy>("normal");
  const [impactResult, setImpactResult] = useState<ScoreImpactResult | null>(null);

  // Available redistribute targets: only normal-policy questions (backend excludes full_marks)
  const availableTargets = allQuestions.filter(
    (q) => q.id !== questionId && (!q.scorePolicy || q.scorePolicy === "normal"),
  );

  // ── Helpers ────────────────────────────────────────────────────────────

  const computeImpact = useCallback(
    (policy: ExamQuestionScorePolicy, redistributeTargetIds: string[] = []) => {
      return simulateScoreImpact({
        questions: impactContext.questions,
        studentIds: impactContext.studentIds,
        answersByStudent: impactContext.answersByStudent,
        targetQuestionId: questionId,
        newPolicy: policy,
        redistributeTargetIds,
      });
    },
    [impactContext, questionId],
  );

  const openImpactDialog = useCallback(
    (policy: ExamQuestionScorePolicy, redistributeTargetIds: string[] = []) => {
      setImpactPolicy(policy);
      setImpactResult(computeImpact(policy, redistributeTargetIds));
      setImpactOpen(true);
    },
    [computeImpact],
  );

  const commitPolicy = useCallback(
    async (policy: ExamQuestionScorePolicy, redistributeTargetIds?: string[]) => {
      if (!contestId) return;
      setSubmitting(true);
      try {
        await setExamQuestionScorePolicy(
          contestId,
          questionId,
          policy,
          policy === "redistribute" ? { redistribute_to: redistributeTargetIds ?? [] } : undefined,
        );
        onPolicyChanged?.();
      } catch {
        // Error handled by caller's refresh
      } finally {
        setSubmitting(false);
        setImpactOpen(false);
        setRedistributeModalOpen(false);
      }
    },
    [contestId, questionId, onPolicyChanged],
  );

  // ── Menu action handler ────────────────────────────────────────────────

  const handleMenuAction = useCallback(
    (policy: ExamQuestionScorePolicy) => {
      if (policy === currentPolicy) return;

      if (policy === "redistribute") {
        // Open target selection first; impact shown after targets chosen
        setPendingRedistributeTargetIds([]);
        setRedistributeModalKey((k) => k + 1);
        setRedistributeModalOpen(true);
        return;
      }

      openImpactDialog(policy);
    },
    [currentPolicy, openImpactDialog],
  );

  // ── Redistribute confirm: store targets then show impact ──────────────

  const handleRedistributeTargetsChosen = useCallback(
    (targetIds: string[]) => {
      setPendingRedistributeTargetIds(targetIds);
      setRedistributeModalOpen(false);

      openImpactDialog("redistribute", targetIds);
    },
    [openImpactDialog],
  );

  // ── Impact dialog actions ──────────────────────────────────────────────

  const handleImpactConfirm = useCallback(() => {
    if (impactPolicy === "redistribute") {
      commitPolicy("redistribute", pendingRedistributeTargetIds);
    } else {
      commitPolicy(impactPolicy);
    }
  }, [impactPolicy, commitPolicy, pendingRedistributeTargetIds]);

  const handleBackToTargetSelection = useCallback(() => {
    setImpactOpen(false);
    setRedistributeModalKey((k) => k + 1);
    setRedistributeModalOpen(true);
  }, []);

  return (
    <>
      <Menu
        label={menuLabel ?? t("grading.scorePolicy.menuTitle", "分數政策")}
        align="end"
        onOpenChange={(open) => { if (open) onMenuOpen?.(); }}
        items={[
          ...leadingItems,
          {
            key: "excluded",
            separated: leadingItems.length > 0,
            label: currentPolicy === "excluded"
              ? `✓  ${t("grading.scorePolicy.excluded", "不計分")}`
              : t("grading.scorePolicy.setExcluded", "設為不計分"),
            disabled: currentPolicy === "excluded",
            onSelect: () => handleMenuAction("excluded"),
          },
          {
            key: "full_marks",
            label: currentPolicy === "full_marks"
              ? `✓  ${t("grading.scorePolicy.fullMarks", "送分")}`
              : t("grading.scorePolicy.setFullMarks", "設為送分"),
            disabled: currentPolicy === "full_marks",
            onSelect: () => handleMenuAction("full_marks"),
          },
          {
            key: "redistribute",
            label: currentPolicy === "redistribute"
              ? `✓  ${t("grading.scorePolicy.redistribute", "配分重分配")}`
              : t("grading.scorePolicy.setRedistribute", "設為配分重分配"),
            disabled: currentPolicy === "redistribute",
            onSelect: () => handleMenuAction("redistribute"),
          },
          ...(currentPolicy === "normal" ? [] : [{
            key: "normal",
            separated: true,
            label: t("grading.scorePolicy.setNormal", "恢復正常計分"),
            onSelect: () => handleMenuAction("normal"),
          }]),
          ...trailingItems,
        ]}
      />

      {/* Redistribute target selection */}
      <RedistributeTargetModal
        key={redistributeModalKey}
        open={redistributeModalOpen}
        questionIndex={questionIndex}
        questionLabel={questionLabel}
        availableTargets={availableTargets}
        initialSelectedIds={pendingRedistributeTargetIds}
        onClose={() => setRedistributeModalOpen(false)}
        onConfirm={handleRedistributeTargetsChosen}
        submitting={submitting}
      />

      <ScorePolicyImpactDialog
        open={impactOpen}
        newPolicy={impactPolicy}
        impactResult={impactResult}
        submitting={submitting}
        onClose={() => setImpactOpen(false)}
        onConfirm={handleImpactConfirm}
        onBackToTargetSelection={
          impactPolicy === "redistribute" ? handleBackToTargetSelection : undefined
        }
      />
    </>
  );
}
