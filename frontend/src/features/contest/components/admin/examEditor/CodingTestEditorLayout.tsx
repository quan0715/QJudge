import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Add, DataBase } from "@carbon/icons-react";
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
import { QuestionListAddButton, QuestionListRail, type QuestionListMove } from "@/features/contest/components/questionList/QuestionListRail";
import { useAppShellSecondaryDocked } from "@/shared/ui/kit";
import styles from "./CodingCompose.module.scss";
import EmbeddedProblemEditor from "./EmbeddedProblemEditor";
import QuestionSourcePanel from "./QuestionSourcePanel";
import { codingProblemPageContext } from "./editorPageContext";
import useToolbarSaveStatus from "./hooks/useToolbarSaveStatus";

interface CodingTestEditorLayoutProps {
  contestId: string;
  contest: ContestDetail;
  header: React.ReactNode;
  registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void;
  /** In the exam workspace the problem list is the sidebar's second level. */
  workspace?: boolean;
}

type SourceItem =
  | { kind: "bank_question"; questionBankId: string; questionId: string }
  | { kind: "coding_template"; title: string };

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

const CodingTestEditorLayout: React.FC<CodingTestEditorLayoutProps> = ({
  contestId,
  contest,
  header,
  registerBeforeLeave,
  workspace = false,
}) => {
  const { t } = useTranslation("contest");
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
  const [sourcePanelExpanded, setSourcePanelExpanded] = useState(false);
  const [sourceInitialTab, setSourceInitialTab] = useState<"add" | "bank">("add");

  const mainRef = useRef<HTMLElement>(null);
  const reorderTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const railDocked = useAppShellSecondaryDocked() && workspace;

  const effectiveSelectedId =
    selectedId && orderedProblems.some((p) => p.id === selectedId)
      ? selectedId
      : (orderedProblems[0]?.id ?? null);

  const selectedIndex = useMemo(
    () => orderedProblems.findIndex((problem) => problem.id === effectiveSelectedId),
    [orderedProblems, effectiveSelectedId],
  );
  const selectedProblem = selectedIndex >= 0 ? orderedProblems[selectedIndex] : null;
  const prevProblem = selectedIndex > 0 ? orderedProblems[selectedIndex - 1] : undefined;
  const nextProblem =
    selectedIndex >= 0 && selectedIndex < orderedProblems.length - 1
      ? orderedProblems[selectedIndex + 1]
      : undefined;

  usePublishPageContext(selectedProblem ? codingProblemPageContext(selectedProblem) : null);

  const questionEditLocked = !!contest.questionEditLocked;
  const lockedReason = t(
    "examEditor.questionLockedReason",
    "已有考生開始作答，競賽內容已鎖定",
  );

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
      if (questionEditLocked) {
        showToast({ kind: "warning", title: lockedReason });
        return;
      }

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
      lockedReason,
      questionEditLocked,
      refreshAfterListMutation,
      showToast,
      t,
    ],
  );

  const handleScoreChange = useCallback(
    async (contestProblemId: string, maxScore: number) => {
      if (questionEditLocked) {
        showToast({ kind: "warning", title: lockedReason });
        throw new Error(lockedReason);
      }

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
      lockedReason,
      questionEditLocked,
      refreshAfterListMutation,
      showToast,
      t,
    ],
  );

  const insertImportedProblemAt = useCallback(
    async (targetIndex: number, importer: () => Promise<void>) => {
      if (questionEditLocked) {
        showToast({ kind: "warning", title: lockedReason });
        return;
      }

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
        setSourcePanelExpanded(false);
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
      lockedReason,
      orderedProblems,
      questionEditLocked,
      refreshAfterListMutation,
      refreshContest,
      showToast,
      t,
    ],
  );

  const handleInsertFromSource = useCallback(
    async (targetIndex: number, sourceItem: SourceItem) => {
      if (sourceItem.kind === "bank_question") {
        await insertImportedProblemAt(targetIndex, async () => {
          await listSave.track(() =>
            importContestProblemsFromBank(contestId, [
              {
                question_bank_id: sourceItem.questionBankId,
                question_id: sourceItem.questionId,
              },
            ]),
          );
        });
      } else if (sourceItem.kind === "coding_template") {
        await insertImportedProblemAt(targetIndex, async () => {
          await listSave.track(() =>
            createContestProblem(contestId, { title: sourceItem.title }),
          );
        });
      }
    },
    [contestId, insertImportedProblemAt, listSave],
  );

  const handleAddTemplate = useCallback(() => {
    void handleInsertFromSource(orderedProblems.length, {
      kind: "coding_template",
      title: "Hello World",
    });
  }, [handleInsertFromSource, orderedProblems.length]);

  const handleDuplicateCodingProblemExcerpt = useCallback(
    async (problemId: string) => {
      if (questionEditLocked) {
        showToast({ kind: "warning", title: lockedReason });
        return;
      }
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
      lockedReason,
      orderedProblems,
      questionEditLocked,
      refreshContest,
      showToast,
      t,
    ],
  );

  const toggleSourcePanel = (tab: "add" | "bank" = "add") => {
    if (sourcePanelExpanded && sourceInitialTab === tab) {
      setSourcePanelExpanded(false);
      return;
    }
    setSourceInitialTab(tab);
    setSourcePanelExpanded(true);
  };

  const saveText =
    listSave.status === "saving"
      ? t("examWorkspace.publish.saving", "儲存中…")
      : listSave.status === "saved"
        ? t("examWorkspace.publish.saved", "已儲存")
        : listSave.status === "error"
          ? t("answering.status.error", "儲存失敗")
          : null;
  const addLabel = t("workbench.edit.addQuestion", "新增題目");

  return (
    <div className={styles.root} data-rail-docked={railDocked || undefined}>
      <QuestionListRail
        label={t("workbench.edit.questions", "題目")}
        title={workspace ? t("examWorkspace.sidebar.compose", "題目編輯") : undefined}
        header={header ? <div className={styles.legacyWorkbenchHeader}>{header}</div> : undefined}
        total={orderedProblems.reduce((sum, problem) => sum + problemScore(problem), 0)}
        rows={orderedProblems.map((problem, index) => ({
          key: problem.id,
          label: `${problem.label || labelForContestProblemOrder(index)}.`,
          title: problemDisplayTitle(problem),
          score: problemScore(problem),
        }))}
        activeKey={effectiveSelectedId}
        locked={questionEditLocked}
        loading={contestLoading && orderedProblems.length === 0}
        addAction={
          <QuestionListAddButton
            label={addLabel}
            open={sourcePanelExpanded}
            navigation
            testId="contest-editor-open-source"
            onClick={() => toggleSourcePanel("add")}
          />
        }
        footer={
          saveText ? (
            <span className={styles.saveStatus} data-state={listSave.status} role="status">
              {saveText}
            </span>
          ) : undefined
        }
        onSelect={setSelectedId}
        onMove={(move) => handleReorder(applyMove(orderedProblems, move))}
      />

      <div className={styles.mainArea}>
        <main
          ref={mainRef}
          aria-label={t("workbench.edit.editor", "題目編輯")}
          className={styles.main}
        >
          <div className={styles.canvasShell}>
            {questionEditLocked && (
              <div className={styles.noticeBanner} role="status">
                {lockedReason}
              </div>
            )}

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
                frozen={questionEditLocked}
                prevLabel={prevProblem?.label}
                nextLabel={nextProblem?.label}
                onNavigate={(direction) => {
                  const target = direction === "prev" ? prevProblem : nextProblem;
                  if (target) setSelectedId(target.id);
                }}
                onScoreChange={(maxScore) => handleScoreChange(selectedProblem.id, maxScore)}
                onDuplicate={
                  questionEditLocked
                    ? undefined
                    : () => handleDuplicateCodingProblemExcerpt(selectedProblem.problemId)
                }
                onDelete={async () => {
                  await removeContestProblem(contestId, selectedProblem.id);
                  await refreshAfterListMutation();
                }}
                onSaveToBankSuccess={refreshAfterListMutation}
              />
            ) : (
              <div className={styles.emptySheet}>
                <div className={styles.emptyHeader}>
                  <h2>{t("examEditor.noQuestions", "尚無題目")}</h2>
                  {!questionEditLocked && (
                    <p>
                      {t(
                        "examEditor.codingEmptyHint",
                        "建立空白程式題開始撰寫，或直接從既有程式題庫挑選題目加入這場考試。",
                      )}
                    </p>
                  )}
                </div>
                {!questionEditLocked && (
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
                      onClick={() => toggleSourcePanel("bank")}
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
                )}
              </div>
            )}
          </div>
        </main>

        {!questionEditLocked && sourcePanelExpanded && (
          <aside
            className={styles.sourceDrawer}
            aria-label={t("examEditor.sourcePanelTitle", "題目來源")}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setSourcePanelExpanded(false);
              }
            }}
          >
            <div className={styles.drawerBody}>
              <QuestionSourcePanel
                key={sourceInitialTab}
                mode="coding"
                initialTab={sourceInitialTab}
                onClose={() => setSourcePanelExpanded(false)}
                onAddTemplate={handleAddTemplate}
                onAddBankQuestion={(item) => {
                  void handleInsertFromSource(orderedProblems.length, {
                    kind: "bank_question",
                    questionBankId: item.questionBankId,
                    questionId: item.questionId,
                  });
                }}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

export default CodingTestEditorLayout;
