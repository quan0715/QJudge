import {
    startTransition,
    useCallback, useMemo
} from "react";
import type {
    ExamQuestion,
    ExamQuestionType
} from "@/core/entities/contest.entity";
import {
    createExamPaperBlock,
    deleteExamPaperBlock,
    getExamPaper, reorderExamPaperBlocks,
    updateExamPaperBlock,
    type ExamQuestionUpsertPayload,
    type ExistingGradesAction
} from "@/infrastructure/api/repositories";
import {
    buildDuplicatePayload,
    DEFAULT_QUESTION_PAYLOADS,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import {
    movePaperItem,
    toReorderPayload,
    type PaperMoveTarget,
} from "@/features/contest/domain/paperMoveModel";
import { buildQuestionDeleteConfirm } from "@/features/contest/components/questionWorkbench/questionDeleteConfirm";
import type { AddMenuChoice } from "./WorkbenchQuestionTypeMenu";
import type { useWorkbenchPaper } from "./useWorkbenchPaper";

export interface WorkbenchEditActions {
  saveQuestion(
    questionId: string,
    payload: Partial<ExamQuestionUpsertPayload>,
    action?: ExistingGradesAction,
  ): Promise<void>;
  saveGroup(
    groupId: string,
    group: { title?: string; shared_stem_markdown?: string },
  ): Promise<void>;
  duplicate(questionId: string): Promise<void>;
  remove(itemId: string): Promise<void>;
  move(itemId: string, target: PaperMoveTarget): Promise<void>;
  saveToBank(question: ExamQuestion): void;
  addChild(groupId: string, type: ExamQuestionType): Promise<void>;
  /** Locked edits are saved by hand; resolves true when the teacher drops them. */
  confirmDiscard(): Promise<boolean>;
}

export function useWorkbenchEdits({
  contestId, t, showToast, paper, applyPaper, setImportOpen, setBankQuestion, confirm,
  track, structuralBusy, loadPaper, getCounts, refreshImpact, selected, beforeLeave,
  writeSelection,
}: ReturnType<typeof useWorkbenchPaper>) {
  const failed = useCallback(
    (err: unknown) =>
      showToast({
        kind: "error",
        title: t("workbench.edit.operationFailed", "操作失敗"),
        subtitle: err instanceof Error ? err.message : String(err),
      }),
    [showToast, t],
  );

  const runSave = useCallback(
    async (operation: () => Promise<unknown>, gradesChanged = false) => {
      try {
        await track(async () => {
          await operation();
          await loadPaper();
          if (gradesChanged) refreshImpact();
        });
      } catch (err) {
        failed(err);
        throw err;
      }
    },
    [track, loadPaper, failed, refreshImpact],
  );

  const structural = useCallback(
    async (operation: () => Promise<void>) => {
      if (structuralBusy.current) return;
      structuralBusy.current = true;
      try {
        await beforeLeave.current?.();
        await track(operation);
      } catch (err) {
        try {
          await loadPaper();
        } catch {
          /* Keep the last known server snapshot when reload also fails. */
        }
        failed(err);
      } finally {
        structuralBusy.current = false;
      }
    },
    [track, loadPaper, failed, beforeLeave, structuralBusy],
  );

  const actions = useMemo<WorkbenchEditActions>(
    () => ({
      saveQuestion: async (id, payload, action) =>
        runSave(
          () => updateExamPaperBlock(contestId, id, {
            kind: "question",
            question: {
              ...payload,
              ...(action ? { existing_grades_action: action } : {}),
            },
          }),
          action === "regrade" || action === "mark_pending",
        ),
      saveGroup: async (id, group) => {
        await runSave(() =>
          updateExamPaperBlock(contestId, id, { kind: "group", group }),
        );
      },
      move: async (id, target) =>
        structural(async () => {
          if (!paper) return;
          const blocks = movePaperItem(paper.blocks, id, target);
          if (blocks === paper.blocks) return;
          const previous = paper;
          applyPaper({
            ...paper,
            blocks,
            questions: blocks.flatMap((b) =>
              b.kind === "group" ? b.children : [b.question],
            ),
          });
          try {
            applyPaper(
              await reorderExamPaperBlocks(contestId, toReorderPayload(blocks)),
            );
          } catch (err) {
            applyPaper(previous);
            throw err;
          }
        }),
      addChild: async (groupId, type) =>
        structural(async () => {
          const updated = await updateExamPaperBlock(contestId, groupId, {
            kind: "group",
            children: [DEFAULT_QUESTION_PAYLOADS[type]],
          });
          await loadPaper();
          if (updated.kind === "group") {
            writeSelection(updated.children.at(-1)?.id ?? groupId);
          }
        }),
      duplicate: async (id) =>
        structural(async () => {
          const latest = await loadPaper();
          const source = latest.questions.find((q) => q.id === id);
          if (!source) return;
          const payload = buildDuplicatePayload(source, source.order + 1);
          if (source.groupId) {
            const block = await updateExamPaperBlock(
              contestId,
              source.groupId,
              { kind: "group", children: [payload] },
            );
            await loadPaper();
            if (block.kind === "group") {
              writeSelection(block.children.at(-1)?.id ?? block.id);
            }
          } else {
            const block = await createExamPaperBlock(contestId, {
              kind: "question",
              question: payload,
            });
            await loadPaper();
            writeSelection(block.id);
          }
        }),
      remove: async (id) => {
        const block = paper?.blocks.find((item) => item.id === id);
        const questionIds =
          block?.kind === "group" ? block.children.map((child) => child.id) : [id];
        const answerCount = questionIds.reduce(
          (sum, questionId) =>
            sum + (getCounts(questionId)?.total ?? 0),
          0,
        );
        const accepted = await confirm(
          buildQuestionDeleteConfirm(t, { count: answerCount, unit: "answers" }),
        );
        if (!accepted) return;
        await structural(async () => {
          const parent = paper?.blocks.find(
            (block) =>
              block.kind === "group" &&
              block.children.some((child) => child.id === id),
          );
          await deleteExamPaperBlock(contestId, id);
          const next = await getExamPaper(contestId);
          startTransition(() => {
            if (parent && selected === id) writeSelection(parent.id);
            applyPaper(next);
          });
        });
      },
      saveToBank: setBankQuestion,
      confirmDiscard: () =>
        confirm({
          title: t("workbench.edit.discardTitle", "要捨棄未儲存的變更嗎？"),
          body: t(
            "workbench.edit.discardBody",
            "這題的修改還沒儲存，離開後就會遺失。",
          ),
          danger: true,
          confirmLabel: t("workbench.edit.discard", "捨棄變更"),
          cancelLabel: t("workbench.edit.stayHere", "留在這題"),
        }),
    }),
    [
      contestId,
      runSave,
      structural,
      paper,
      loadPaper,
      selected,
      writeSelection,
      confirm,
      t,
      applyPaper,
      getCounts,
      setBankQuestion,
    ],
  );

  const add = async (choice: AddMenuChoice) => {
    if (choice.kind === "bank") {
      setImportOpen(true);
      return;
    }
    const block = paper?.blocks.find(
      (b) =>
        b.id === selected ||
        (b.kind === "group" && b.children.some((q) => q.id === selected)),
    );
    if (choice.kind === "question" && block?.kind === "group") {
      await actions.addChild(block.id, choice.type);
      return;
    }
    await structural(async () => {
      const order =
        block?.kind === "group"
          ? Math.max(block.group.order, ...block.children.map((q) => q.order)) + 1
          : block?.question.order != null
            ? block.question.order + 1
            : (paper?.questions.length ?? 0);
      const created = await createExamPaperBlock(
        contestId,
        choice.kind === "group"
          ? {
              kind: "group",
              group: {
                title: t("workbench.edit.newGroup", "新題組"),
                shared_stem_markdown: "",
                order,
              },
            }
          : {
              kind: "question",
              question: { ...DEFAULT_QUESTION_PAYLOADS[choice.type], order },
            },
      );
      await loadPaper();
      writeSelection(created.id);
    });
  };

  return { structural, actions, add };
}
