import { DocumentImport } from "@/shared/ui/kit/TeacherIcons";
import { GroupObjects } from "@/shared/ui/kit/FormatIcons";
import type {
    ExamQuestionType
} from "@/core/entities/contest.entity";
import {
    importExamQuestionsFromBank
} from "@/infrastructure/api/repositories";
import QuestionBankImportModal from "@/features/contest/components/admin/examEditor/QuestionBankImportModal";
import { SaveToBankModal } from "@/features/question-banks/components/SaveToBankModal";
import { EmptyState } from "@/shared/ui/EmptyState";
import { QUESTION_KIND_ICON } from "@/shared/ui/questionType";
import { Button } from "@/shared/ui/kit";
import { QuestionListRail } from "@/features/contest/components/questionList/QuestionListRail";
import { ConfirmModal } from "@/shared/ui/modal";
import { PublishCheckBar } from "./PublishCheckBar";
import { PublishCheckDrawer } from "./PublishCheckDrawer";
import { WorkbenchEditRail } from "./WorkbenchEditRail";
import { ContestTranslationsProvider } from "@/features/contest/components/translations/ContestTranslationsProvider";
import { WorkbenchGroupEditor } from "./WorkbenchGroupEditor";
import { WorkbenchQuestionEditor } from "./WorkbenchQuestionEditor";
import styles from "./WorkbenchEdit.module.scss";
import { useWorkbenchPaper } from "./useWorkbenchPaper";
import { useWorkbenchEdits } from "./useWorkbenchEdits";

export type { WorkbenchEditActions } from "./useWorkbenchEdits";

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
  const model = useWorkbenchPaper(registerBeforeLeave);
  const {
    contestId, answered, t, railDocked, drawer, railTitle, paper, error, setError,
    checksOpen, setChecksOpen, review, setReview, mainRef, importOpen, setImportOpen,
    bankQuestion, setBankQuestion, modalProps, saveStatus, loadPaper, getCounts, issues,
    rows, selectedRow, selectedBlockId, registerFlush, writeSelection, select,
    domainFilter, visibleRows, goIssue,
  } = model;
  const { structural, actions, add } = useWorkbenchEdits(model);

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
