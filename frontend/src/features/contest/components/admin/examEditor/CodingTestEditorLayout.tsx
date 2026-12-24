import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Add } from "@popcornt/ui";
import { DataBase, DocumentImport } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type {
  ContestDetail,
  ContestProblemSummary,
} from "@/core/entities/contest.entity";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { labelForContestProblemOrder } from "@/features/contest/domain/contestProblemOrderLabel";
import {
  createContestProblem,
  duplicateContestProblem,
  getContest,
  importContestProblemsFromBank,
  removeContestProblem,
  reorderContestProblems,
  updateContestProblemScore,
} from "@/infrastructure/api/repositories";
import { useToast } from "@/shared/contexts";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { useDomainFilter } from "@/features/contest/components/assessmentDomains/useDomainFilter";
import { QuestionListRail, type QuestionListMove } from "@/features/contest/components/questionList/QuestionListRail";
import { ContestTranslationsProvider } from "@/features/contest/components/translations/ContestTranslations";
import { TranslateExamTool, useTranslationRowStatus } from "@/features/contest/components/translations/TranslateExamTool";
import { QuestionAddMenu } from "@/features/contest/components/questionWorkbench/QuestionAddMenu";
import { buildQuestionDeleteConfirm } from "@/features/contest/components/questionWorkbench/questionDeleteConfirm";
import { QUESTION_KIND_ICON, useQuestionTypeLabel } from "@/shared/ui/questionType";
import { ConfirmModal, useConfirmModal } from "@/shared/ui/modal";
import { useAppShellDrawer, useAppShellSecondaryDocked } from "@/shared/ui/kit";
import styles from "./CodingCompose.module.scss";
import EmbeddedProblemEditor from "./EmbeddedProblemEditor";
import QuestionBankImportModal from "./QuestionBankImportModal";
import { codingProblemPageContext } from "./editorPageContext";
import useToolbarSaveStatus from "./hooks/useToolbarSaveStatus";

interface CodingTestEditorLayoutProps {
  contestId: string;
  contest: ContestDetail;
  registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void;
}

const PLACEHOLDER_PROBLEM_TITLE = /^test\s*-\s*q\d+$/i;

const problemDisplayTitle = (problem: ContestProblemSummary): string => {
  const rawTitle = (problem.title || "").trim();
  if (rawTitle.length > 0 && !PLACEHOLDER_PROBLEM_TITLE.test(rawTitle)) return rawTitle;
  return problem.label ? `Problem ${problem.label}` : "Untitled Problem";
};

/** The order after a move: the problem taken out and put back beside its neighbour. */
/** A problem without its own score counts for 100, as its score field shows. */
const problemScore = (problem: ContestProblemSummary) => problem.maxScore ?? 100;

const applyMove = (list: ContestProblemSummary[], { key, neighborKey, position }: QuestionListMove) => {
  const moving = list.find((problem) => problem.id === key);
  if (!moving) return list;
  const rest = list.filter((problem) => problem.id !== key);
  const at = rest.findIndex((problem) => problem.id === neighborKey);
  if (at < 0) return list;
  rest.splice(position === "before" ? at : at + 1, 0, moving);
  return rest;
};

const sortProblems = (rows: ContestProblemSummary[]): ContestProblemSummary[] =>
  [...rows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const moveProblem = (
  list: ContestProblemSummary[],
  fromIndex: number,
  toIndex: number,
): ContestProblemSummary[] => {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) {
    return list;
  }

  const copy = [...list];
  const [item] = copy.splice(fromIndex, 1);
  if (!item) return list;
  copy.splice(toIndex, 0, item);

  return copy.map((problem, order) => ({
    ...problem,
    order,
    label: labelForContestProblemOrder(order),
  }));
};

const resolveInsertedContestProblemId = (
  beforeIds: Set<string>,
  afterList: ContestProblemSummary[],
): string | null => {
  const inserted = afterList.find((problem) => !beforeIds.has(problem.id));
  return inserted?.id ?? null;
};

const CodingTestEditorLayout: React.FC<CodingTestEditorLayoutProps> = (props) => (
  <ContestTranslationsProvider contestId={props.contestId}>
    <CodingTestEditor {...props} />
  </ContestTranslationsProvider>
);

const CodingTestEditor: React.FC<CodingTestEditorLayoutProps> = ({
  contestId,
  contest,
  registerBeforeLeave,
}) => {
  const { t } = useTranslation("contest");
  const translationStatus = useTranslationRowStatus();
  const { showToast } = useToast();
  const { refreshContest, loading: contestLoading } = useContest();
  const listSave = useToolbarSaveStatus();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [orderedProblems, setOrderedProblems] = useState<ContestProblemSummary[]>(() =>
    sortProblems(contest.problems ?? []),
  );
  const [syncedProblems, setSyncedProblems] = useState(contest.problems);
  if (contest.problems !== syncedProblems) {
    setSyncedProblems(contest.problems);
    setOrderedProblems(sortProblems(contest.problems ?? []));
  }
  const [bankImportOpen, setBankImportOpen] = useState(false);
  const { confirm, modalProps } = useConfirmModal();
  const codingLabel = useQuestionTypeLabel()("coding");

  const mainRef = useRef<HTMLElement>(null);
  const reorderTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const railDocked = useAppShellSecondaryDocked();
  const drawer = useAppShellDrawer();

  const effectiveSelectedId =
    selectedId && orderedProblems.some((p) => p.id === selectedId)
      ? selectedId
      : (orderedProblems[0]?.id ?? null);

  const selectedIndex = useMemo(
    () => orderedProblems.findIndex((problem) => problem.id === effectiveSelectedId),
    [orderedProblems, effectiveSelectedId],
  );
  const selectedProblem = selectedIndex >= 0 ? orderedProblems[selectedIndex] : null;
  const domainFilter = useDomainFilter(contestId, orderedProblems, effectiveSelectedId, setSelectedId);
  const visibleProblems = orderedProblems.filter(p => domainFilter.matches(p.id));
  const visibleIndex = visibleProblems.findIndex(p => p.id === effectiveSelectedId);
  const prevProblem = visibleProblems[visibleIndex - 1];
  const nextProblem = visibleProblems[visibleIndex + 1];

  usePublishPageContext(selectedProblem ? codingProblemPageContext(selectedProblem) : null);

  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [selectedProblem?.id]);

  useEffect(() => {
    return () => {
      if (reorderTimeoutRef.current) clearTimeout(reorderTimeoutRef.current);
    };
  }, []);

  const fetchLatestProblems = useCallback(async (): Promise<ContestProblemSummary[]> => {
    const latest = await getContest(contestId);
    return sortProblems(latest?.problems ?? []);
  }, [contestId]);

  const refreshAfterListMutation = useCallback(async () => {
    await refreshContest();
    const latest = await fetchLatestProblems();
    setOrderedProblems(latest);
  }, [fetchLatestProblems, refreshContest]);

  const pendingReorder = useRef<(() => Promise<void>) | null>(null);
  const writingOrder = useRef<Promise<void> | null>(null);
  const flushOrder = useCallback(async () => {
    if (reorderTimeoutRef.current) clearTimeout(reorderTimeoutRef.current);
    while (pendingReorder.current || writingOrder.current) {
      if (writingOrder.current) {
        await writingOrder.current;
      } else {
        const write = pendingReorder.current!;
        pendingReorder.current = null;
        writingOrder.current = write().finally(() => {
          writingOrder.current = null;
        });
        await writingOrder.current;
      }
    }
  }, []);

  useEffect(() => {
    registerBeforeLeave?.(flushOrder);
    return () => registerBeforeLeave?.(null);
  }, [flushOrder, registerBeforeLeave]);

  const handleReorder = useCallback(
    (newOrder: ContestProblemSummary[]) => {
      const normalized = newOrder.map((problem, order) => ({
        ...problem,
        order,
        label: labelForContestProblemOrder(order),
      }));
      setOrderedProblems(normalized);

      if (reorderTimeoutRef.current) clearTimeout(reorderTimeoutRef.current);
      pendingReorder.current = async () => {
        try {
          await listSave.track(() =>
            reorderContestProblems(
              contestId,
              normalized.map((problem, order) => ({ id: problem.id, order })),
            ),
          );
        } catch (error) {
          console.error("Failed to reorder contest problems", error);
          showToast({
            kind: "error",
            title: t("examEditor.sortUpdateFailed", "排序更新失敗"),
          });
          if (!pendingReorder.current) await refreshAfterListMutation();
          throw error;
        }
      };
      reorderTimeoutRef.current = setTimeout(() => {
        void flushOrder().catch(() => {});
      }, 600);
    },
    [
      contestId,
      flushOrder,
      listSave,
      refreshAfterListMutation,
      showToast,
      t,
    ],
  );

  const handleScoreChange = useCallback(
    async (contestProblemId: string, maxScore: number) => {
      try {
        await listSave.track(() =>
          updateContestProblemScore(contestId, contestProblemId, maxScore),
        );
        await refreshAfterListMutation();
      } catch (error) {
        console.error("Failed to update contest problem score", error);
        showToast({
          kind: "error",
          title: t("examEditor.saveFailed", "儲存失敗"),
          subtitle: error instanceof Error ? error.message : undefined,
        });
        throw error;
      }
    },
    [
      contestId,
      listSave,
      refreshAfterListMutation,
      showToast,
      t,
    ],
  );

  const insertImportedProblemAt = useCallback(
    async (targetIndex: number, importer: () => Promise<void>) => {
      const beforeIds = new Set(orderedProblems.map((problem) => problem.id));
      try {
        await importer();
        await refreshContest();
        const latest = await fetchLatestProblems();
        setOrderedProblems(latest);

        const insertedId = resolveInsertedContestProblemId(beforeIds, latest);
        if (!insertedId) {
          showToast({
            kind: "warning",
            title: t("examEditor.sourceInsertFallback", "題目已新增至尾端"),
            subtitle: t(
              "examEditor.sourceInsertFallbackDetail",
              "無法精準識別新題目，已改為尾端插入",
            ),
          });
          return;
        }

        const currentIndex = latest.findIndex((problem) => problem.id === insertedId);
        if (currentIndex < 0) return;

        const boundedIndex = Math.max(0, Math.min(targetIndex, latest.length - 1));
        if (boundedIndex !== currentIndex) {
          const moved = moveProblem(latest, currentIndex, boundedIndex);
          setOrderedProblems(moved);
          await listSave.track(() =>
            reorderContestProblems(
              contestId,
              moved.map((problem, order) => ({ id: problem.id, order })),
            ),
          );
          await refreshAfterListMutation();
        }

        setSelectedId(insertedId);
      } catch (error) {
        console.error("Failed to insert imported coding problem", error);
        showToast({ kind: "error", title: t("examEditor.addFailed", "新增失敗") });
        await refreshAfterListMutation();
      }
    },
    [
      contestId,
      fetchLatestProblems,
      listSave,
      orderedProblems,
      refreshAfterListMutation,
      refreshContest,
      showToast,
      t,
    ],
  );

  /** Bank picks are appended in one request, then the last one opens. */
  const handleImportFromBank = useCallback(
    async (items: Array<{ questionBankId: string; questionId: string }>) => {
      if (items.length === 0) return;
      const beforeIds = new Set(orderedProblems.map((problem) => problem.id));
      try {
        await listSave.track(() =>
          importContestProblemsFromBank(
            contestId,
            items.map((item) => ({
              question_bank_id: item.questionBankId,
              question_id: item.questionId,
            })),
          ),
        );
        await refreshContest();
        const latest = await fetchLatestProblems();
        setOrderedProblems(latest);
        const added = latest.filter((problem) => !beforeIds.has(problem.id));
        if (added.length > 0) setSelectedId(added[added.length - 1].id);
      } catch (error) {
        console.error("Failed to import coding problems from bank", error);
        showToast({ kind: "error", title: t("examEditor.addFailed", "新增失敗") });
        await refreshAfterListMutation();
      }
    },
    [contestId, fetchLatestProblems, listSave, orderedProblems, refreshAfterListMutation, refreshContest, showToast, t],
  );

  const handleAddTemplate = useCallback(() => {
    void insertImportedProblemAt(orderedProblems.length, async () => {
      await listSave.track(() => createContestProblem(contestId, { title: "Hello World" }));
    });
  }, [contestId, insertImportedProblemAt, listSave, orderedProblems.length]);

  const handleDuplicateCodingProblemExcerpt = useCallback(
    async (problemId: string) => {
      const beforeIds = new Set(orderedProblems.map((p) => p.id));
      try {
        await listSave.track(() =>
          duplicateContestProblem(contestId, { problem_id: problemId }),
        );
        await refreshContest();
        const latest = await fetchLatestProblems();
        setOrderedProblems(latest);
        const inserted = latest.find((p) => !beforeIds.has(p.id));
        if (inserted) {
          setSelectedId(inserted.id);
        }
        showToast({
          kind: "success",
          title: t("examEditor.questionCopied", "題目已複製"),
        });
      } catch (err) {
        console.error("Failed to duplicate contest problem", err);
        showToast({
          kind: "error",
          title: t("examEditor.copyFailed", "複製失敗"),
          subtitle: err instanceof Error ? err.message : undefined,
        });
      }
    },
    [
      contestId,
      fetchLatestProblems,
      listSave,
      orderedProblems,
      refreshContest,
      showToast,
      t,
    ],
  );

  const addLabel = t("workbench.edit.addQuestion", "新增題目");

  return (
    <div className={styles.root} data-rail-docked={railDocked || undefined}>
      <QuestionListRail
        label={t("workbench.edit.questions", "題目")}
        title={t("examWorkspace.sidebar.compose", "題目編輯")}
        total={orderedProblems.reduce((sum, problem) => sum + problemScore(problem), 0)}
        rows={orderedProblems.map((problem, index) => ({
          key: problem.id,
          label: `${problem.label || labelForContestProblemOrder(index)}.`,
          title: problemDisplayTitle(problem),
          score: problemScore(problem),
          icon: QUESTION_KIND_ICON.coding,
          iconLabel: codingLabel,
          status: translationStatus(problem.id),
        })).filter(row => domainFilter.matches(row.key))}
        filter={domainFilter.control}
        activeKey={effectiveSelectedId}
        loading={contestLoading && orderedProblems.length === 0}
        tools={<TranslateExamTool onOpen={() => drawer.open && drawer.close()} />}
        addAction={
          <QuestionAddMenu
            label={addLabel}
            items={[
              { id: "coding", label: codingLabel, icon: QUESTION_KIND_ICON.coding },
              {
                id: "bank",
                label: t("workbench.edit.importBank", "從題庫匯入…"),
                icon: DocumentImport,
                divided: true,
              },
            ]}
            onPick={(id) => {
              if (drawer.open) drawer.close();
              if (id === "bank") setBankImportOpen(true);
              else handleAddTemplate();
            }}
          />
        }
        onSelect={setSelectedId}
        onMove={domainFilter.filtered ? undefined : (move) => handleReorder(applyMove(orderedProblems, move))}
      />

      <div className={styles.mainArea}>
        <main
          ref={mainRef}
          aria-label={t("workbench.edit.editor", "題目編輯")}
          className={styles.main}
        >
          <div className={styles.canvasShell}>
            {selectedProblem ? (
              <EmbeddedProblemEditor
                key={selectedProblem.id}
                contestProblemId={selectedProblem.id}
                contestId={contestId}
                orderLabel={
                  selectedProblem.label || labelForContestProblemOrder(selectedIndex)
                }
                contestBinding={{
                  sourceBank: selectedProblem.sourceBank ?? null,
                  sourceMode: selectedProblem.sourceMode,
                }}
                score={selectedProblem.maxScore}
                prevLabel={prevProblem?.label}
                nextLabel={nextProblem?.label}
                onNavigate={(direction) => {
                  const target = direction === "prev" ? prevProblem : nextProblem;
                  if (target) setSelectedId(target.id);
                }}
                onScoreChange={(maxScore) => handleScoreChange(selectedProblem.id, maxScore)}
                onDuplicate={() => handleDuplicateCodingProblemExcerpt(selectedProblem.problemId)}
                onDelete={async (discardPending) => {
                  const accepted = await confirm(
                    buildQuestionDeleteConfirm(t, {
                      count: selectedProblem.submissionCount ?? 0,
                      unit: "submissions",
                    }),
                  );
                  if (!accepted) return;
                  discardPending();
                  const neighbour = nextProblem ?? prevProblem;
                  try {
                    await listSave.track(() => removeContestProblem(contestId, selectedProblem.id));
                  } catch (error) {
                    showToast({
                      kind: "error",
                      title: t("examEditor.deleteFailed", "刪除失敗"),
                      subtitle: error instanceof Error ? error.message : undefined,
                    });
                    return;
                  }
                  setSelectedId(neighbour?.id ?? null);
                  await refreshAfterListMutation();
                }}
                listSaveStatus={listSave.status}
                onSaveToBankSuccess={refreshAfterListMutation}
              />
            ) : (
              <div className={styles.emptySheet}>
                <div className={styles.emptyHeader}>
                  <h2>{t("examEditor.noQuestions", "尚無題目")}</h2>
                  <p>
                    {t(
                      "examEditor.codingEmptyHint",
                      "建立空白程式題開始撰寫，或直接從既有程式題庫挑選題目加入這場考試。",
                    )}
                  </p>
                </div>
                <div className={styles.starterGrid}>
                  <button
                    type="button"
                    className={styles.starterCard}
                    onClick={handleAddTemplate}
                  >
                    <Add size={18} className={styles.starterIcon} aria-hidden="true" />
                    <span className={styles.starterCopy}>
                      <span className={styles.starterTitle}>
                        {t("examEditor.createQuestion", "直接建立新題目")}
                      </span>
                      <span className={styles.starterDesc}>
                        {t(
                          "examEditor.codingCreateStarterDesc",
                          "從空白題目開始，撰寫題敘並上傳評測測資",
                        )}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.starterCard}
                    data-navigation=""
                    onClick={() => setBankImportOpen(true)}
                  >
                    <DataBase size={18} className={styles.starterIcon} aria-hidden="true" />
                    <span className={styles.starterCopy}>
                      <span className={styles.starterTitle}>
                        {t("examEditor.importFromBank", "從題庫匯入")}
                      </span>
                      <span className={styles.starterDesc}>
                        {t(
                          "examEditor.codingImportStarterDesc",
                          "從既有程式題庫瀏覽並一鍵匯入題目",
                        )}
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

      </div>
      <QuestionBankImportModal
        open={bankImportOpen}
        category="coding"
        onClose={() => setBankImportOpen(false)}
        onConfirm={async (items) => {
          setBankImportOpen(false);
          await handleImportFromBank(items);
        }}
      />
      <ConfirmModal {...modalProps} />
    </div>
  );
};

export default CodingTestEditorLayout;
