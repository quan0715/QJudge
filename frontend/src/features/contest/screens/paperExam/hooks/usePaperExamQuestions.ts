import { useContestPolling } from "../../../hooks/useContestPolling";
import { useState, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getExamPaper } from "@/infrastructure/api/repositories/examPaper.repository";
import { getMyExamAnswers } from "@/infrastructure/api/repositories/examAnswers.repository";
import type {
  ExamPaperSection,
  ExamQuestion,
  ExamQuestionGroup,
} from "@/core/entities/contest.entity";
import type { ExamItem } from "../../../types/exam.types";
import { useToast } from "@/shared/contexts/ToastContext";
import { hasAnswerContent, unwrapExamAnswerValue } from "../../../domain/studentAnswerState";

export function usePaperExamQuestions(contestId: string | undefined, rehearsal = false) {
  const { t } = useTranslation("contest");
  const tRef = useRef(t);
  const [examQuestions, setExamQuestions] = useState<ExamQuestion[]>([]);
  const [groups, setGroups] = useState<ExamQuestionGroup[]>([]);
  const [sections, setSections] = useState<ExamPaperSection[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(() => Boolean(contestId));
  const [savedVersions, setSavedVersions] = useState<Record<string, string> | null>(null);
  const [answerLoadFailed, setAnswerLoadFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const { showToast } = useToast();

  // Only a different attempt context discards the local draft. A paper refresh never does.
  const [owner, setOwner] = useState({ contestId, rehearsal });
  if (owner.contestId !== contestId || owner.rehearsal !== rehearsal) {
    setOwner({ contestId, rehearsal });
    setAnswers({});
    setSavedVersions(null);
    setAnswerLoadFailed(false);
    if (owner.contestId !== contestId) {
      setExamQuestions([]);
      setGroups([]);
      setSections([]);
      setLoadingQuestions(Boolean(contestId));
    }
  }

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const items: ExamItem[] = useMemo(
    () => examQuestions.map((q) => ({ kind: "question" as const, data: q })),
    [examQuestions],
  );

  const answeredIds = useMemo(() => {
    const ids = new Set<string>();
    for (const { id } of examQuestions) {
      const value = answers[id];
      if (hasAnswerContent(value)) ids.add(id);
    }
    return ids;
  }, [answers, examQuestions]);

  const refreshPaper = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (!contestId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let busy = false;
    async function loadPaper(id: string, initial: boolean) {
      if (busy || signal.aborted) return;
      busy = true;
      try {
        const paper = await getExamPaper(id, signal);
        if (signal.aborted) return;
        setExamQuestions(paper.questions);
        setGroups(paper.groups);
        setSections(paper.sections);
      } catch {
        if (initial && !signal.aborted) {
          showToast({
            kind: "error",
            title: tRef.current("answering.error.loadQuestionsFailed"),
            subtitle: tRef.current("answering.error.loadQuestionsSubtitle"),
          });
        }
      } finally {
        busy = false;
        if (initial && !signal.aborted) setLoadingQuestions(false);
      }
    }
    refreshPaper.current = () => loadPaper(contestId, false);
    void loadPaper(contestId, true);
    return () => {
      refreshPaper.current = null;
      controller.abort();
    };
  }, [contestId, showToast]);

  useContestPolling(async () => refreshPaper.current?.(), {
    intervalMs: contestId ? 30_000 : undefined,
    refreshOnVisible: true,
  });

  // Load existing answers on mount
  useEffect(() => {
    let isCurrent = true;

    if (!contestId) {
      return () => {
        isCurrent = false;
      };
    }

    if (rehearsal) return;
    getMyExamAnswers(contestId)
      .then((savedAnswers) => {
        if (!isCurrent) return;
        const map: Record<string, unknown> = {};
        for (const a of savedAnswers) {
          map[a.questionId] = unwrapExamAnswerValue(a.answer);
        }
        // Retain edits made while this fetch was pending, including deliberate empty values.
        setAnswers(current => ({ ...map, ...current }));
        setSavedVersions(Object.fromEntries(savedAnswers.map(a => [a.questionId, a.updatedAt])));
        setAnswerLoadFailed(false);
      })
      .catch((error: unknown) => {
        if (!isCurrent) return;
        const status = typeof error === "object" && error !== null
          ? (error as { response?: { status?: number } }).response?.status
          : undefined;
        if (status === 404) {
          setSavedVersions({});
          setAnswerLoadFailed(false);
        } else {
          setAnswerLoadFailed(true);
          showToast({
            kind: "error",
            title: tRef.current("answering.error.loadAnswersFailed"),
            subtitle: tRef.current("answering.error.loadAnswersSubtitle"),
          });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [contestId, request, showToast, rehearsal]);

  return {
    savedVersions,
    loadingAnswers: !rehearsal && savedVersions === null,
    answerLoadFailed,
    retryLoad: () => setRequest(previous => previous + 1),
    examQuestions,
    groups,
    sections,
    items,
    answers,
    setAnswers,
    answeredIds,
    loadingQuestions,
  };
}
