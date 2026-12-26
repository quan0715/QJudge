import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ungradeExamAnswer } from "@/infrastructure/api/repositories/examAnswers.repository";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useToast } from "@/shared/contexts/ToastContext";
import type { GradingAnswerRow } from "../gradingTypes";
import type { useGradingData } from "../useGradingData";
import type { GradeDraft } from "./gradingWorkbenchModel";
import type { useQuestionSuggestions } from "./useQuestionSuggestions";
import { useWorkbenchDrafts } from "./useWorkbenchDrafts";
import { isPendingSuggestion, type WorkbenchStudentRow as StudentRow } from "./workbenchRowModel";

type Options = {
  contestId: string;
  gradeAnswer: ReturnType<typeof useGradingData>["gradeAnswer"];
  reloadGrading: () => Promise<GradingAnswerRow[]>;
  invalidateProgress: () => Promise<void>;
  suggestions: ReturnType<typeof useQuestionSuggestions>;
  aiScores: Record<string, GradeDraft>;
  unitAnswers: GradingAnswerRow[];
  displayedRows: StudentRow[];
  openRow: (id: string | null) => void;
  registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void;
};

export function useWorkbenchGrading({
  contestId, gradeAnswer, reloadGrading, invalidateProgress, suggestions, aiScores,
  unitAnswers, displayedRows, openRow, registerBeforeLeave,
}: Options) {
  const { t } = useTranslation("contest");
  const { user } = useAuth();
  const { showToast } = useToast();
  const [drafts, setDrafts] = useWorkbenchDrafts(contestId, String(user?.id ?? ""));
  const [saving, setSaving] = useState(false);
  const pendingSave = useRef<Promise<void> | null>(null);
  useEffect(() => {
    registerBeforeLeave?.(async () => { await pendingSave.current; });
    return () => registerBeforeLeave?.(null);
  }, [registerBeforeLeave]);
  const [ungradeTarget, setUngradeTarget] = useState<GradingAnswerRow | null>(null);
  const pendingAnswers = unitAnswers.filter((row) => isPendingSuggestion(row, suggestions.suggestions[row.id]));
  const suggestionScores = Object.fromEntries(
    pendingAnswers.map((row) => [
      row.id,
      { score: suggestions.suggestions[row.id].score ?? 0, feedback: suggestions.suggestions[row.id].reason },
    ]),
  );

  const clearDrafts = (answers: GradingAnswerRow[]) =>
    setDrafts((previous) => {
      const next = { ...previous };
      for (const answer of answers) delete next[answer.id];
      return next;
    });

  const advance = (row: StudentRow) => {
    const index = displayedRows.indexOf(row);
    openRow(index < 0 ? null : displayedRows[index + 1]?.studentId ?? null);
  };

  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);

  const run = async (task: () => Promise<void>) => {
    if (pendingSave.current) return;
    setSaving(true);
    try {
      pendingSave.current = Promise.resolve().then(task);
      await pendingSave.current;
    } catch (err) {
      showToast({
        kind: "error",
        title: t("grading.saveFailed", "儲存評分失敗，請重試"),
        subtitle: err instanceof Error ? err.message : String(err),
      });
    } finally {
      pendingSave.current = null;
      setSaving(false);
    }
  };

  const ungrade = () => {
    const answer = ungradeTarget;
    if (!answer || answer.score === null) return;
    const expected = { score: answer.score, feedback: answer.feedback };
    setUngradeTarget(null);
    void run(async () => {
      try {
        await ungradeExamAnswer(contestId, answer.id, expected);
      } catch (error) {
        if ((error as { status?: number })?.status !== 409) throw error;
        showToast({ kind: "error", title: t("workbench.ungradeConflict", "評分已變更，未撤回。") });
      }
      // Both a successful withdrawal and a conflict supersede this answer's local draft.
      clearDrafts([answer]);
      await reloadGrading();
    });
  };

  const save = (row: StudentRow) =>
    run(async () => {
      const edited = row.answers.filter((answer) => drafts[answer.id] || (answer.score === null && aiScores[answer.id]));
      let changed = false;
      try {
        for (const answer of edited) {
          const value = drafts[answer.id] ?? aiScores[answer.id];
          await gradeAnswer(answer.id, value.score, value.feedback);
          changed = true;
          clearDrafts([answer]);
        }
      } finally {
        if (changed) await invalidateProgress();
      }
      if (edited.length) showToast({ kind: "success", title: t("workbench.saved", "評分已儲存") });
      advance(row);
    });

  const adopt = async (answers: GradingAnswerRow[]) => {
    await suggestions.adopt(answers.map(row => ({
      row, ...(drafts[row.id] ?? suggestionScores[row.id]),
    })));
    clearDrafts(answers);
    await reloadGrading();
  };

  const primary = (row: StudentRow) => {
    if (row.source !== "suggestion") return save(row);
    return run(async () => {
      await adopt(row.answers.filter(answer => suggestionScores[answer.id]));
      advance(row);
    });
  };

  const secondary = (row: StudentRow) => {
    if (row.source !== "suggestion") {
      clearDrafts(row.answers);
      openRow(null);
      return;
    }
    void run(async () => {
      const answers = row.answers.filter(answer => suggestionScores[answer.id]);
      await suggestions.skip(answers.map(answer => answer.id));
      clearDrafts(answers);
      advance(row);
    });
  };

  const adoptAll = () =>
    run(async () => {
      await adopt(pendingAnswers);
      showToast({ kind: "success", title: t("workbench.adoptedAll", "已採用 {{count}} 份建議", { count: pendingAnswers.length }) });
    });

  const onDraftChange = (id: string, draft: GradeDraft) =>
    setDrafts(previous => ({ ...previous, [id]: draft }));

  return {
    drafts, onDraftChange, primary, secondary, adoptAll, saving, run, suggestionScores,
    pendingCount: pendingAnswers.length, ungrade, ungradeTarget, setUngradeTarget,
  };
}
