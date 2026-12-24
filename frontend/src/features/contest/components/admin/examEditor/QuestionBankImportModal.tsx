import React, { useCallback, useEffect, useMemo, useState } from "react";
import { TextInput, Dialog, DialogBar, DialogTitle, DialogClose, DialogBody, DialogFooter, DialogAction, DialogCancel, Spinner, Select, Choice } from "@/shared/ui/kit";
import type { BankQuestion, QuestionBank } from "@/core/entities/question-bank.entity";
import { listMine, listQuestions } from "@/infrastructure/api/repositories/questionBank.repository";
import { getQuestionDisplayTitle } from "@/features/question-banks/components/questionBankProblemManagement.utils";
import QuestionBankPreviewCard from "@/features/question-banks/components/QuestionBankPreviewCard";
import styles from "./QuestionBankImportModal.module.scss";

export interface BankImportSelectionItem {
  questionBankId: string;
  questionId: string;
  title: string;
  questionType?: "coding" | "exam";
  prompt?: string;
  options?: unknown[];
  correctAnswer?: unknown;
  score?: number;
  metadata?: Record<string, unknown>;
}

interface QuestionBankImportModalProps {
  open: boolean;
  category: "coding" | "exam";
  onClose: () => void;
  onConfirm: (items: BankImportSelectionItem[]) => Promise<void>;
}

const PLACEHOLDER_BANK: QuestionBank = {
  id: "placeholder",
  name: "Question Bank",
  description: "",
  icon: "",
  coverUrl: "",
  category: "exam",
  questionCount: 0,
};

const QuestionBankImportModal: React.FC<QuestionBankImportModalProps> = ({
  open,
  category,
  onClose,
  onConfirm,
}) => {
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>("");
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [keyword, setKeyword] = useState("");

  const loadBanks = useCallback(async () => {
    setLoadingBanks(true);
    setError(null);
    try {
      const mine = await listMine();
      const filtered = mine.filter((bank) => bank.category === category);
      setBanks(filtered);
      if (filtered.length > 0) {
        setSelectedBankId((prev) => prev || filtered[0].id);
      } else {
        setSelectedBankId("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load question banks");
    } finally {
      setLoadingBanks(false);
    }
  }, [category]);

  const loadQuestions = useCallback(async (bankId: string) => {
    if (!bankId) {
      setQuestions([]);
      return;
    }
    setLoadingQuestions(true);
    setError(null);
    try {
      const rows = await listQuestions(bankId);
      const normalized = rows.filter((q) => q.questionType === category);
      setQuestions(normalized);
      setSelectedQuestionIds([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load bank questions");
    } finally {
      setLoadingQuestions(false);
    }
  }, [category]);

  useEffect(() => {
    if (!open) return;
    void loadBanks();
  }, [loadBanks, open]);

  useEffect(() => {
    if (!open) return;
    if (!selectedBankId) return;
    void loadQuestions(selectedBankId);
  }, [loadQuestions, open, selectedBankId]);

  const filteredQuestions = useMemo(() => {
    const keywordLower = keyword.trim().toLowerCase();
    if (!keywordLower) return questions;
    return questions.filter((item) => {
      const title = item.title?.toLowerCase() || "";
      const prompt = item.prompt?.toLowerCase() || "";
      return title.includes(keywordLower) || prompt.includes(keywordLower);
    });
  }, [keyword, questions]);

  const selectedBank = useMemo(
    () => banks.find((bank) => bank.id === selectedBankId) || null,
    [banks, selectedBankId]
  );
  const allVisibleSelected =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((question) => selectedQuestionIds.includes(question.id));

  const toggleQuestion = (id: string, checked: boolean) => {
    setSelectedQuestionIds((prev) =>
      checked ? [...prev, id] : prev.filter((row) => row !== id)
    );
  };

  const toggleAllVisible = (checked: boolean) => {
    setSelectedQuestionIds((prev) => {
      if (checked) {
        const merged = new Set(prev);
        filteredQuestions.forEach((row) => merged.add(row.id));
        return [...merged];
      }
      const removeIds = new Set(filteredQuestions.map((row) => row.id));
      return prev.filter((id) => !removeIds.has(id));
    });
  };

  const handleConfirm = async () => {
    if (!selectedBankId || selectedQuestionIds.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const itemMap = new Map(questions.map((q) => [q.id, q]));
      const payload: BankImportSelectionItem[] = [];
      for (const id of selectedQuestionIds) {
        const question = itemMap.get(id);
        if (!question) continue;
        payload.push({
          questionBankId: selectedBankId,
          questionId: id,
          title: getQuestionDisplayTitle(question),
          questionType: question.questionType,
          prompt: question.prompt || "",
          options: question.options || [],
          correctAnswer: question.correctAnswer,
          score: question.score,
          metadata:
            question.metadata && typeof question.metadata === "object"
              ? question.metadata
              : undefined,
        });
      }
      await onConfirm(payload);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to import questions");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => { if (!submitting) onClose(); }}>
      <DialogBar>
        <DialogTitle>Import from Question Bank</DialogTitle>
        <DialogClose label="Close" disabled={submitting} />
      </DialogBar>
      <DialogBody>
        {loadingBanks ? (
          <Spinner label="Loading banks..." />
        ) : (
          <>
            <Select
              id="contest-import-bank-select"
              label="Question bank"
              value={selectedBankId}
              onChange={setSelectedBankId}
              options={
                banks.length
                  ? banks.map(({ id, name }) => ({ value: id, label: name }))
                  : [{ value: "", label: "No bank available" }]
              }
            />

            <div className={styles.searchRow}>
              <TextInput type="search" hideLabel
                id="contest-import-search"
                className={styles.search}
                label="Search questions"
                placeholder="Search questions"
                value={keyword}
                onChange={(event) => setKeyword((event.target as HTMLInputElement).value || "")}
              />
            </div>

            <div className={styles.selectionBar}>
              <Choice
                type="checkbox"
                id="contest-import-select-all"
                checked={allVisibleSelected}
                disabled={filteredQuestions.length === 0}
                onChange={(event) => toggleAllVisible(event.target.checked)}
              >{`Select all visible (${filteredQuestions.length})`}</Choice>
              <span className={styles.selectionCount}>Selected: {selectedQuestionIds.length}</span>
            </div>

            <div className={styles.galleryRegion}>
              {loadingQuestions ? (
                <Spinner label="Loading questions..." />
              ) : filteredQuestions.length === 0 ? (
                <p className={styles.emptyText}>No question found</p>
              ) : (
                <div className={styles.galleryGrid}>
                  {filteredQuestions.map((item) => (
                    <div key={item.id} className={styles.galleryCell}>
                      <QuestionBankPreviewCard
                        question={item}
                        bank={selectedBank || { ...PLACEHOLDER_BANK, id: selectedBankId || PLACEHOLDER_BANK.id }}
                        selected={selectedQuestionIds.includes(item.id)}
                        showSelection
                        iconVariant="neutral"
                        onClick={() => {
                          const checked = !selectedQuestionIds.includes(item.id);
                          toggleQuestion(item.id, checked);
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <p className={styles.errorText}>{error}</p>
            )}
          </>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogCancel disabled={submitting} onClick={onClose}>Cancel</DialogCancel>
        <DialogAction loading={submitting} disabled={loadingQuestions || selectedQuestionIds.length === 0} onClick={() => void handleConfirm()}>
          {submitting ? "Importing..." : "Import Selected"}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
};

export default QuestionBankImportModal;
