import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Menu, OverflowMenuHorizontal } from "@popcornt/ui";
import type { ExamPaper, ExamPaperBlock } from "@/core/entities/contest.entity";
import {
  createExamPaperBlock, deleteExamPaperBlock, getExamPaper, importExamQuestionsFromBank,
  reorderExamPaperBlocks, updateExamPaperBlock,
} from "@/infrastructure/api/repositories";
import { buildDuplicatePayload, DEFAULT_QUESTION_PAYLOADS } from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { buildQuestionDeleteConfirm } from "@/features/contest/components/questionWorkbench/questionDeleteConfirm";
import { WorkbenchQuestionTypeMenu } from "@/features/contest/screens/settings/workbench/edit/WorkbenchQuestionTypeMenu";
import { buildPaperBreakdown } from "@/features/contest/screens/exam/steps/prepare/prepareModel";
import { movePaperItem, toReorderPayload, type PaperMoveTarget } from "@/features/contest/domain/paperMoveModel";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { useToast } from "@/shared/contexts";
import { PanelBar, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { ConfirmModal, useConfirmModal } from "@/shared/ui/modal";
import { useWorkspaceLocation } from "../../hooks/useWorkspaceLocation";
import type { Workspace } from "../../hooks/useWorkspace";
import { useWorkbench } from "./WorkbenchContext";
import styles from "./Workspace.module.scss";

const Bank = lazy(() => import("@/features/contest/components/admin/examEditor/QuestionBankImportModal"));

/** Keep a grouped question within its parent. Top-level questions move past whole groups. */
function adjacent(blocks: ExamPaperBlock[], id: string, delta: 1 | -1): PaperMoveTarget | null {
  const position = delta < 0 ? "before" : "after";
  for (const block of blocks) {
    if (block.kind !== "group") continue;
    const index = block.children.findIndex((q) => q.id === id);
    if (index < 0) continue;
    const next = block.children[index + delta];
    return next ? { zone: "group", groupId: block.id, refQuestionId: next.id, position } : null;
  }
  const index = blocks.findIndex((b) => b.id === id);
  const next = index >= 0 && blocks[index + delta];
  return next ? { zone: "top", refBlockId: next.id, position } : null;
}

export function PaperTools({ workspace, reviewing }: { workspace: Workspace; reviewing: boolean }) {
  const { t } = useTranslation("agent");
  const { t: tc } = useTranslation("contest");
  const { confirm, modalProps } = useConfirmModal();
  const { showToast } = useToast();
  const bench = useWorkbench();
  const { select } = useWorkspaceLocation();
  const { paper, question, examId } = workspace;
  const [bank, setBank] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const writing = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  if (!bench || !examId || paper.status !== "ready") return null;

  const { count, totalScore } = buildPaperBreakdown(paper.questions);
  const mutate = async (write: (latest: ExamPaper) => Promise<string | undefined>) => {
    if (writing.current || reviewing || paper.answered || !active.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await workspace.prepareSend();
      const latest = await getExamPaper(examId);
      if (!active.current) return;
      const id = await write(latest);
      if (!active.current) return;
      setBank(false);
      const { questions } = await paper.reload();
      if (active.current && id && questions.some((q) => q.id === id)) workspace.select(id);
    } catch (error) {
      showToast({ kind: "error", title: t("bench.failure"), subtitle: error instanceof Error ? error.message : undefined });
    } finally {
      writing.current = false;
      if (active.current) setBusy(false);
    }
  };
  const move = (id: string, delta: 1 | -1) => void mutate(async ({ blocks }) => {
    const target = adjacent(blocks, id, delta);
    if (target) await reorderExamPaperBlocks(examId, toReorderPayload(movePaperItem(blocks, id, target)));
    return id;
  });
  const duplicate = (id: string) => void mutate(async ({ questions }) => {
    const source = questions.find((q) => q.id === id);
    if (!source) return;
    const payload = buildDuplicatePayload(source, source.order + 1);
    if (source.groupId) {
      const block = await updateExamPaperBlock(examId, source.groupId, { kind: "group", children: [payload] });
      return block.kind === "group" ? block.children.at(-1)?.id : undefined;
    }
    return (await createExamPaperBlock(examId, { kind: "question", question: payload })).id;
  });
  const remove = async (id: string) => {
    if (!await confirm(buildQuestionDeleteConfirm(tc, { count: 0, unit: "answers" }))) return;
    await mutate(async ({ questions }) => {
      const index = questions.findIndex((q) => q.id === id);
      if (index < 0) return;
      await deleteExamPaperBlock(examId, id);
      // Move before reloading so the fallback for missing deep links does not jump to question one.
      const neighbor = questions[index + 1] ?? questions[index - 1];
      if (active.current && neighbor) select(neighbor.id);
      return undefined;
    });
  };
  const editable = !reviewing && !paper.answered;
  return (
    <PanelBar className={styles.paperTools}>
      <ToolbarSegment disabled={busy} onClick={() => bench.configure(examId, paper.contest?.boundClassroomId)}>
        {t("bench.settings")}
      </ToolbarSegment>
      <span className={styles.total}>{t("bench.summary", { count, score: formatScoreCompact(totalScore) })}</span>
      <ToolbarSpacer />
      {editable && <>
        <div className={styles.addQuestion}>
          <WorkbenchQuestionTypeMenu toolbar questionsOnly disabled={busy} label={t("bench.add")} onAdd={(choice) => {
            if (choice.kind !== "question") return;
            void mutate(async ({ blocks, questions }) => {
              const order = Math.max(-1, ...questions.map((q) => q.order),
                ...blocks.map((b) => b.kind === "group" ? b.group.order : b.question.order)) + 1;
              return (await createExamPaperBlock(examId, {
                kind: "question", question: { ...DEFAULT_QUESTION_PAYLOADS[choice.type], order },
              })).id;
            });
          }} />
        </div>
        <Menu label={t("bench.tools")}
          trigger={<ToolbarSegment square disabled={busy} aria-label={t("bench.tools")}><OverflowMenuHorizontal size={16} /></ToolbarSegment>}
          items={[
            { key: "bank", label: t("bench.bank"), onSelect: () => setBank(true) },
            ...(question ? [
              { key: "up", label: t("bench.up"), disabled: !adjacent(paper.blocks ?? [], question.id, -1), onSelect: () => move(question.id, -1) },
              { key: "down", label: t("bench.down"), disabled: !adjacent(paper.blocks ?? [], question.id, 1), onSelect: () => move(question.id, 1) },
              { key: "copy", label: t("bench.duplicate"), onSelect: () => duplicate(question.id) },
              { key: "remove", label: t("bench.remove"), onSelect: () => void remove(question.id) },
            ] : []),
          ]} />
      </>}
      {bank && <Suspense fallback={null}>
        <Bank open category="exam" onClose={() => !busy && setBank(false)}
          onConfirm={(items) => mutate(async (before) => {
            await importExamQuestionsFromBank(examId, {
              items: items.map((item) => ({ question_bank_id: item.questionBankId, question_id: item.questionId })),
            });
            const after = await getExamPaper(examId);
            return after.questions.find((q) => !before.questions.some((old) => old.id === q.id))?.id;
          })} />
      </Suspense>}
      <ConfirmModal {...modalProps} />
    </PanelBar>
  );
}
