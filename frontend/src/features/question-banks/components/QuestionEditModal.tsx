import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, Dialog, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { WorkbenchQuestionEditor } from "@/features/contest/screens/settings/workbench/edit/WorkbenchQuestionEditor";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { updateQuestion } from "@/infrastructure/api/repositories/questionBank.repository";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import CodingQuestionEditPanel from "./CodingQuestionEditPanel";
import { toExamQuestion, getQuestionDisplayTitle, resolveExamQuestionType } from "./questionBankProblemManagement.utils";
import styles from "./QuestionEditModal.module.scss";

interface QuestionEditModalProps {
  open: boolean;
  question: BankQuestion | null;
  bank: QuestionBank;
  onRequestClose: () => void;
  onDelete: (question: BankQuestion) => Promise<void>;
  onDuplicate: (question: BankQuestion) => Promise<void>;
  onSaved: (question: BankQuestion) => void;
}

const CorrectAnswerSection = ({ question }: { question: BankQuestion }) => {
  const { t } = useTranslation("common");
  const examType = resolveExamQuestionType(question);
  const options = Array.isArray(question.options) ? question.options.map(String) : [];
  const answer = question.correctAnswer;
  const isChoice = examType === "single_choice" || examType === "multiple_choice" || examType === "true_false";

  const resolveIndex = (val: unknown): number => {
    if (typeof val === "boolean") return val ? 0 : 1;
    return Number(val);
  };

  const formatChoiceAnswer = (val: unknown): string => {
    if (Array.isArray(val)) {
      return val.map((i) => { const idx = resolveIndex(i); return `${String.fromCharCode(65 + idx)}. ${options[idx] ?? ""}`; }).join(", ");
    }
    const i = resolveIndex(val);
    return `${String.fromCharCode(65 + i)}. ${options[i] ?? ""}`;
  };

  const hasAnswer = answer != null && (typeof answer !== "string" || answer.length > 0);

  return (
    <div style={{ marginTop: "var(--qj-space-4)", borderLeft: "3px solid var(--qj-brand)", paddingLeft: "var(--qj-space-3)" }}>
      <span style={{ fontSize: "0.6875rem", fontWeight: 600, color: "var(--qj-text-secondary)", letterSpacing: "0.02em", textTransform: "uppercase" as const }}>
        {t("questionBank.correctAnswer", "正確答案")}
      </span>
      <div style={{ fontSize: "0.875rem", marginTop: "var(--qj-space-1)", fontWeight: 500, color: hasAnswer ? "var(--qj-success)" : "var(--qj-text-secondary)" }}>
        {!hasAnswer
          ? t("questionBank.noCorrectAnswer", "尚未設定正確答案")
          : isChoice
            ? formatChoiceAnswer(answer)
            : <MarkdownRenderer>{String(answer)}</MarkdownRenderer>}
      </div>
    </div>
  );
};

type EditorProps = Omit<QuestionEditModalProps, "question"> & { question: BankQuestion };

function BankWorkbench({ bank, question, onSaved, onRequestClose, onDelete, onDuplicate, open }: EditorProps) {
  const { t } = useTranslation("common");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [status, setStatus] = useState<ToolbarSaveStatus>("idle");
  const [confirm, setConfirm] = useState<"delete" | "duplicate" | "discard" | null>(null);
  const [busy, setBusy] = useState(false);
  const flush = useRef<(() => Promise<void>) | null>(null);
  const discard = useRef<(() => void) | null>(null);
  const latest = useRef(question);
  const registerFlush = useCallback((save: typeof flush.current, cancel?: () => void) => {
    flush.current = save;
    discard.current = cancel ?? null;
  }, []);
  const saved = (row: BankQuestion) => {
    latest.current = row;
    onSaved(row);
  };

  const finish = async (action: "close" | "duplicate" | "delete" | "discard") => {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "discard" || action === "delete") {
        discard.current?.();
      } else {
        try {
          await flush.current?.();
        } catch {
          setStatus("error");
          setConfirm(action === "close" ? "discard" : null);
          return;
        }
      }
      if (action === "delete") await onDelete(latest.current);
      else if (action === "duplicate") await onDuplicate(latest.current);
      else onRequestClose();
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const close = <DialogClose label={t("button.close", "關閉")} disabled={busy} />;
  const duplicate = async () => setConfirm("duplicate");
  const remove = async () => setConfirm("delete");
  const label = String(Number(question.order ?? 0) + 1);
  const exam = toExamQuestion(bank.id, question);
  const deleting = confirm === "delete";
  const discarding = confirm === "discard";
  const duplicateLabel = t("questionBank.duplicateQuestion", "複製題目");
  return (
    <Dialog initialFocusRef={titleRef} open={open} onClose={() => void finish("close")} size="xl" preventCloseOnClickOutside>
      <DialogTitle ref={titleRef} tabIndex={-1} className={styles.srOnly}>{getQuestionDisplayTitle(question)}</DialogTitle>
      <DialogBody className={styles.body}>
        <div className={styles.canvas}>
          {question.questionType === "coding" ? (
            <CodingQuestionEditPanel
              bankId={bank.id} question={question} onSaved={saved} close={close}
              label={label} onDuplicate={duplicate} onDelete={remove} registerFlush={registerFlush}
            />
          ) : (
            <WorkbenchQuestionEditor
              label={label + "."}
              question={exam}
              locked={false}
              saveStatus={status}
              registerFlush={registerFlush}
              actions={{
                duplicate,
                remove,
                saveQuestion: async (_, payload) => {
                  setStatus("saving");
                  try {
                    const row = await updateQuestion(bank.id, question.bankItemId, {
                      question_type: "exam",
                      prompt: payload.prompt,
                      options: payload.options ?? [],
                      correct_answer: payload.correct_answer ?? null,
                      metadata: { ...question.metadata, question_type: payload.question_type },
                    });
                    saved(row);
                    setStatus("saved");
                  } catch (error) {
                    setStatus("error");
                    throw error;
                  }
                },
              }}
              bank={{
                close,
                preview: (draft) => (
                  <>
                    <MarkdownRenderer enableHighlight enableCopy>{draft.prompt}</MarkdownRenderer>
                    {draft.options?.map((option, i) => (
                      <p key={i}>{String.fromCharCode(65 + i)}. {option}</p>
                    ))}
                    <CorrectAnswerSection question={{
                      ...question, options: draft.options ?? [], correctAnswer: draft.correct_answer,
                      metadata: { ...question.metadata, question_type: draft.question_type },
                    }} />
                  </>
                ),
              }}
            />
          )}
        </div>
      </DialogBody>
      <ConfirmDialog
        open={confirm !== null}
        danger={deleting || discarding}
        loading={busy}
        title={discarding ? t("message.saveFailed", "儲存失敗") : deleting
          ? t("questionBank.confirmDelete", "確認刪除？")
          : t("questionBank.confirmDuplicate", "確認複製？")}
        body={discarding ? t("questionBank.discardBody", "仍有變更尚未儲存，確定要捨棄並關閉嗎？") : deleting
          ? t("questionBank.confirmDeleteDesc", "此操作無法復原")
          : t("questionBank.confirmDuplicateDesc", "將複製此題目到目前的題庫中")}
        confirmLabel={discarding ? t("contest:workbench.edit.discard", "捨棄變更") : deleting
          ? t("button.delete", "刪除") : duplicateLabel}
        cancelLabel={t("button.cancel", "取消")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => { if (confirm) void finish(confirm); }}
      />
    </Dialog>
  );
}

export default function QuestionEditModal(props: QuestionEditModalProps) {
  return props.open && props.question
    ? <BankWorkbench key={props.question.bankItemId} {...props} question={props.question} />
    : null;
}
