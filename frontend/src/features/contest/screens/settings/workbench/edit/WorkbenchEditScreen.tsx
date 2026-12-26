import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DocumentImport } from "@/shared/ui/kit/TeacherIcons";
import { GroupObjects } from "@/shared/ui/kit/FormatIcons";
import { useDomainFilter } from "@/features/contest/components/assessmentDomains/useDomainFilter";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type {
  ExamPaper,
  ExamQuestion,
  ExamQuestionType,
} from "@/core/entities/contest.entity";
import {
  createExamPaperBlock,
  deleteExamPaperBlock,
  getExamPaper,
  importExamQuestionsFromBank,
  reorderExamPaperBlocks,
  updateExamPaperBlock,
  type ExamQuestionUpsertPayload,
  type ExistingGradesAction,
} from "@/infrastructure/api/repositories";
import QuestionBankImportModal from "@/features/contest/components/admin/examEditor/QuestionBankImportModal";
import {
  buildDuplicatePayload,
  DEFAULT_QUESTION_PAYLOADS,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import { useEditorImpactData } from "@/features/contest/components/admin/examEditor/hooks/useEditorImpactData";
import useToolbarSaveStatus from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { useContest } from "@/features/contest/contexts";
import {
  getExamPublishIssueItems,
  type ExamPublishIssueItem,
} from "@/features/contest/domain/examPublishIssues";
import {
  movePaperItem,
  toReorderPayload,
  type PaperMoveTarget,
} from "@/features/contest/domain/paperMoveModel";
import { SaveToBankModal } from "@/features/question-banks/components/SaveToBankModal";
import { useToast } from "@/shared/contexts/ToastContext";
import { EmptyState } from "@/shared/ui/EmptyState";
import { QUESTION_KIND_ICON } from "@/shared/ui/questionType";
import { Button, useAppShellDrawer, useAppShellSecondaryDocked } from "@/shared/ui/kit";
import { QuestionListRail } from "@/features/contest/components/questionList/QuestionListRail";
import { buildQuestionDeleteConfirm } from "@/features/contest/components/questionWorkbench/questionDeleteConfirm";
import type { QuestionEditorTabId } from "@/features/contest/components/questionWorkbench/questionEditorTabs";
import { ConfirmModal, useConfirmModal } from "@/shared/ui/modal";
import { PublishCheckBar } from "./PublishCheckBar";
import { PublishCheckDrawer } from "./PublishCheckDrawer";
import { WorkbenchEditRail } from "./WorkbenchEditRail";
import { ContestTranslationsProvider } from "@/features/contest/components/translations/ContestTranslationsProvider";
import { WorkbenchGroupEditor } from "./WorkbenchGroupEditor";
import { WorkbenchQuestionEditor } from "./WorkbenchQuestionEditor";
import type { AddMenuChoice } from "./WorkbenchQuestionTypeMenu";
import { buildEditRailRows } from "./editRailModel";
import styles from "./WorkbenchEdit.module.scss";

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

const STARTER_TYPES: Array<{ type: ExamQuestionType; name: string; hint: string }> = [
  { type: "single_choice", name: "單選題", hint: "學生擇一作答・系統自動計分" },
  { type: "multiple_choice", name: "多選題", hint: "學生可複選・系統自動計分" },
  { type: "true_false", name: "是非題", hint: "是非二選一・系統自動計分" },
  { type: "short_answer", name: "簡答題", hint: "短句作答・考後對照參考答案批改" },
  { type: "essay", name: "問答題", hint: "申論長文・考後由教師或 AI 輔助批改" },
];

export default function WorkbenchEditScreen({
  registerBeforeLeave,
}: {
  registerBeforeLeave?: (flush: (() => Promise<void>) | null) => void;
}) {
  const { contest } = useContest();
  const contestId = contest?.id ?? "";
  const answered = contest?.hasExamAttempts ?? false;
  const { t } = useTranslation("contest");
  const railDocked = useAppShellSecondaryDocked();
  const drawer = useAppShellDrawer();
  const railTitle = t("examWorkspace.sidebar.compose", "題目編輯");
  const { showToast } = useToast();
  const [params, setParams] = useSearchParams();
  // A selection written after an awaited save must build on the URL as it is then, not as it was on click.
  const latestParams = useRef(params);
  latestParams.current = params;
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checksOpen, setChecksOpen] = useState(false);
  // `index` is where the item sits; a resolved item keeps the slot its
  // successor moved into, so the teacher stays put until choosing "next".
  const [review, setReview] = useState<{
    item: ExamPublishIssueItem;
    index: number;
    resolved: boolean;
  } | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const applyPaper = useCallback((next: ExamPaper) => {
    setPaper(next);
    setReview((previous) => {
      if (!previous) return null;
      const items = getExamPublishIssueItems(next.questions);
      if (!items.length) return null;
      const index = items.findIndex(
        (item) =>
          item.questionId === previous.item.questionId &&
          item.kind === previous.item.kind,
      );
      return index >= 0
        ? { item: items[index], index, resolved: false }
        : {
            ...previous,
            index: Math.min(previous.index, items.length),
            resolved: true,
          };
    });
    return next;
  }, []);

  const [importOpen, setImportOpen] = useState(false);
  const [bankQuestion, setBankQuestion] = useState<ExamQuestion | null>(null);
  const { confirm, modalProps } = useConfirmModal();
  const { track, status: saveStatus } = useToolbarSaveStatus();
  const structuralBusy = useRef(false);

  const loadPaper = useCallback(async () => {
    const next = await getExamPaper(contestId);
    return applyPaper(next);
  }, [contestId, applyPaper]);

  useEffect(() => {
    let active = true;
    if (contestId) {
      getExamPaper(contestId)
        .then((next) => {
          if (active) applyPaper(next);
        })
        .catch((err) => {
          if (active) setError(String(err));
        });
    }
    return () => {
      active = false;
    };
  }, [contestId, contest?.expandQuestionNumbers, applyPaper]);

  const { getCounts, refresh: refreshImpact } = useEditorImpactData(answered ? contestId : undefined);

  const issues = useMemo(
    () => getExamPublishIssueItems(paper?.questions ?? []),
    [paper],
  );
  const rows = useMemo(
    () => (paper ? buildEditRailRows(paper, issues, t) : []),
    [paper, issues, t],
  );
  const selected = rows.some((row) => row.key === params.get("edit_item"))
    ? params.get("edit_item")
    : (rows[0]?.key ?? null);
  const selectedRow = rows.find((row) => row.key === selected);
  const selectedBlockId = selectedRow?.blockId;

  useEffect(() => {
    if (selected && params.get("edit_item") !== selected) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set("edit_item", selected);
          return next;
        },
        { replace: true },
      );
    }
  }, [selected, params, setParams]);

  const beforeLeave = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    registerBeforeLeave?.(async () => {
      await beforeLeave.current?.();
    });
    return () => registerBeforeLeave?.(null);
  }, [registerBeforeLeave]);

  const registerFlush = useCallback((flush: (() => Promise<void>) | null) => {
    beforeLeave.current = flush;
  }, []);

  const writeSelection = useCallback(
    (id: string, tab?: QuestionEditorTabId) => {
      setParams(
        () => {
          const next = new URLSearchParams(latestParams.current);
          next.set("edit_item", id);
          if (tab) next.set("edit_tab", tab);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const select = useCallback(
    async (id: string, keepReview = false, tab?: QuestionEditorTabId) => {
      try {
        await beforeLeave.current?.();
        if (!keepReview) setReview(null);
        writeSelection(id, tab);
        return true;
      } catch {
        /* The save action reports the error; stay on the draft. */
        return false;
      }
    },
    [writeSelection],
  );

  const domainFilter = useDomainFilter(
    contestId,
    rows.flatMap(row => row.questionId ? [{ id: row.questionId, parent: row.kind === "child" ? row.blockId : undefined }] : []),
    selected,
    select,
  );
  const visibleRows = rows.filter(row => domainFilter.matches(row.key));

  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [selected]);

  const goIssue = async (item: ExamPublishIssueItem) => {
    // Every publish issue (prompt, options, choice answer) lives on the content tab.
    if (await select(item.questionId, true, "content")) {
      setReview({
        item,
        index: issues.findIndex(
          (candidate) =>
            candidate.questionId === item.questionId &&
            candidate.kind === item.kind,
        ),
        resolved: false,
      });
      setChecksOpen(false);
    }
  };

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
    [track, loadPaper, failed],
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

  if (error || !paper) {
    return (
      <div className={styles.root} data-rail-docked={railDocked || undefined}>
        <QuestionListRail
          label={t("workbench.edit.questions", "題目")}
          title={railTitle}
          total={0}
          rows={[]}
          activeKey={null}
          loading={!error}
          onSelect={() => undefined}
          onMove={() => undefined}
        />
        <div className={styles.mainArea}>
          <main className={styles.main}>
            {error ? (
              <EmptyState
                title={error}
                action={
                  <Button
                    kind="secondary"
                    data-navigation=""
                    onClick={() => {
                      setError(null);
                      void loadPaper().catch((err) => setError(String(err)));
                    }}
                  >
                    {t("workbench.edit.retry", "重新載入")}
                  </Button>
                }
              />
            ) : (
              <div className={styles.loadingWrap} role="status">
                {t("workbench.edit.loading", "載入考卷中…")}
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  const currentBlock = paper.blocks.find((b) => b.id === selectedBlockId);
  const currentQuestion =
    currentBlock?.kind === "question"
      ? currentBlock.question
      : selectedRow?.kind === "child"
        ? currentBlock?.children.find((child) => child.id === selectedRow.key)
        : undefined;
  const parentRow =
    selectedRow?.kind === "child" ? rows.find((row) => row.key === selectedRow.blockId) : undefined;
  // Prev/next walks every question; a group joins the walk only while its own page is open.
  const pageId = currentQuestion?.id ?? (currentBlock?.kind === "group" ? currentBlock.id : undefined);
  const pageRows = visibleRows.filter((row) => row.kind !== "group" || row.key === pageId);
  const pageIndex = pageRows.findIndex((row) => row.key === pageId);
  const previousQuestion = pageIndex >= 0 ? pageRows[pageIndex - 1] : undefined;
  const nextQuestion = pageIndex >= 0 ? pageRows[pageIndex + 1] : undefined;
  const navigate = (direction: "prev" | "next") => {
    const target = direction === "prev" ? previousQuestion : nextQuestion;
    if (target) void select(target.key);
  };

  return (
    <ContestTranslationsProvider contestId={contestId}>
    <div className={styles.root} data-rail-docked={railDocked || undefined}>
      <WorkbenchEditRail
        title={railTitle}
        rows={visibleRows}
        filter={domainFilter.control}
        activeKey={selectedRow?.key ?? selectedBlockId ?? null}
        issueCount={issues.length}
        totalScore={paper.questions.reduce((sum, question) => sum + (question.score ?? 0), 0)}
        onSelect={select}
        onMove={domainFilter.filtered ? undefined : (id, target) => actions.move(id, target)}
        onAdd={(choice) => {
          if (drawer.open) drawer.close();
          void add(choice);
        }}
        onOpenPublishCheck={() => {
          if (drawer.open) drawer.close();
          setChecksOpen(true);
        }}
      />
      <div className={styles.mainArea}>
        <main
          ref={mainRef}
          className={styles.main}
          aria-label={t("workbench.edit.editor", "題目編輯")}
        >
          <div className={styles.canvasShell}>
            {review && (
              <PublishCheckBar
                items={issues}
                current={review.item}
                index={review.index}
                resolved={review.resolved}
                onGo={(item) => {
                  void goIssue(item);
                }}
                onOpenAll={() => setChecksOpen(true)}
                onExit={() => setReview(null)}
              />
            )}

            {currentQuestion ? (
              <WorkbenchQuestionEditor
                key={currentQuestion.id}
                contestId={contestId}
                question={currentQuestion}
                highlightField={
                  review &&
                  !review.resolved &&
                  review.item.questionId === currentQuestion.id
                    ? review.item.field
                    : undefined
                }
                label={
                  rows.find((r) => r.key === currentQuestion.id)?.label ?? ""
                }
                locked={answered}
                answerCounts={getCounts(currentQuestion.id)}
                actions={actions}
                saveStatus={saveStatus}
                registerFlush={registerFlush}
                backLabel={parentRow?.label}
                onBack={parentRow ? () => void select(parentRow.key) : undefined}
                prevLabel={previousQuestion?.label}
                nextLabel={nextQuestion?.label}
                onNavigate={navigate}
              />
            ) : currentBlock?.kind === "group" ? (
              <WorkbenchGroupEditor
                key={currentBlock.id}
                block={currentBlock}
                label={rows.find((r) => r.key === currentBlock.id)?.label ?? ""}
                prevLabel={previousQuestion?.label}
                nextLabel={nextQuestion?.label}
                onNavigate={navigate}
                childLabels={
                  new Map(
                    rows
                      .filter((r) => r.kind === "child")
                      .map((r) => [r.key, r.label]),
                  )
                }
                onOpenChild={(id) => {
                  setReview(null);
                  writeSelection(id);
                }}
                actions={actions}
                saveStatus={saveStatus}
                registerFlush={registerFlush}
              />
            ) : (
              <div className={styles.emptySheet}>
                <div className={styles.emptyHeader}>
                    <h2>{t("workbench.edit.emptyPaper", "考卷尚無題目")}</h2>
                    <p>
                      {t(
                        "workbench.edit.emptyPaperHint",
                        "點選下方題型卡片即可開始出題，或從既有題庫匯入題目。",
                      )}
                    </p>
                  </div>
                  <div className={styles.starterGrid}>
                    {STARTER_TYPES.map((item) => {
                      const TypeIcon = QUESTION_KIND_ICON[item.type];
                      return (
                        <button
                          key={item.type}
                          type="button"
                          className={styles.starterCard}
                          onClick={() => void add({ kind: "question", type: item.type })}
                        >
                          <TypeIcon size={18} className={styles.starterIcon} aria-hidden={true} />
                          <span className={styles.starterCopy}>
                            <span className={styles.starterTitle}>
                              {t(`common:questionType.label.${item.type}`, item.name)}
                            </span>
                            <span className={styles.starterDesc}>
                              {t(`workbench.edit.typeHints.${item.type}`, item.hint)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={styles.starterCard}
                      onClick={() => void add({ kind: "group" })}
                    >
                      <GroupObjects size={18} className={styles.starterIcon} aria-hidden="true" />
                      <span className={styles.starterCopy}>
                        <span className={styles.starterTitle}>
                          {t("workbench.edit.addGroup", "題組")}
                        </span>
                        <span className={styles.starterDesc}>
                          {t(
                            "workbench.edit.sharedStemHint",
                            "所有子題共用此題幹，適合閱讀理解、圖表判讀或程式碼追蹤題",
                          )}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={styles.starterCard}
                      onClick={() => void add({ kind: "bank" })}
                    >
                      <DocumentImport size={18} className={styles.starterIcon} aria-hidden="true" />
                      <span className={styles.starterCopy}>
                        <span className={styles.starterTitle}>
                          {t("workbench.edit.importBank", "從題庫匯入…")}
                        </span>
                      </span>
                    </button>
                  </div>
                </div>
            )}
          </div>
        </main>

        <PublishCheckDrawer
          open={checksOpen}
          items={issues}
          describe={(item) => {
            const question = paper.questions.find(
              (q) => q.id === item.questionId,
            );
            const row = rows.find((r) => r.key === item.questionId);
            return {
              label: row?.label ?? "",
              title: question?.prompt.split("\n")[0] ?? "",
              typeText: row?.typeText ?? "",
            };
          }}
          onPick={(item) => {
            void goIssue(item);
          }}
          onClose={() => setChecksOpen(false)}
        />
      </div>
      <ConfirmModal {...modalProps} />
      <QuestionBankImportModal
        open={importOpen}
        category="exam"
        onClose={() => setImportOpen(false)}
        onConfirm={async (items) => {
          await structural(async () => {
            await importExamQuestionsFromBank(contestId, {
              items: items.map((item) => ({
                question_bank_id: item.questionBankId,
                question_id: item.questionId,
              })),
            });
            const next = await loadPaper();
            setImportOpen(false);
            const last = next.blocks.at(-1);
            if (last) select(last.id);
          });
        }}
      />
      <SaveToBankModal
        open={bankQuestion !== null}
        onClose={() => setBankQuestion(null)}
        sourceType="exam_question"
        sourceId={bankQuestion?.id ?? ""}
        sourceTitle={bankQuestion?.prompt.slice(0, 60) ?? ""}
      />
    </div>
    </ContestTranslationsProvider>
  );
}
