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
import { isOpenAnswerDocument } from "@/shared/ui/editor";

import { hasAnswerContent } from "../../../domain/studentAnswerState";

function unwrapExamAnswerValue(answer: Record<string, unknown>): unknown {
  if ("selected" in answer) return answer.selected;
  if ("document" in answer && isOpenAnswerDocument(answer.document)) return answer.document;
  if ("text" in answer) return answer.text;
  return answer;
}

export function usePaperExamQuestions(contestId: string | undefined) {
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

  // Fetch exam questions
  useEffect(() => {
    let isCurrent = true;

    if (!contestId) {
      return () => {
        isCurrent = false;
      };
    }

    queueMicrotask(() => {
      if (isCurrent) setLoadingQuestions(true);
    });
    let busy = false;
    async function loadPaper(id: string, initial: boolean) {
      if (busy) return;
      busy = true;
      try {
        const paper = await getExamPaper(id);
        if (!isCurrent) return;
        setExamQuestions(paper.questions);
        setGroups(paper.groups);
        setSections(paper.sections);
      } catch {
        if (isCurrent && initial) {
          setExamQuestions([]);
          setGroups([]);
          setSections([]);
          showToast({
            kind: "error",
            title: tRef.current("answering.error.loadQuestionsFailed"),
            subtitle: tRef.current("answering.error.loadQuestionsSubtitle"),
          });
        }
      } finally {
        busy = false;
        if (isCurrent && initial) setLoadingQuestions(false);
      }
    }
    void loadPaper(contestId, true);
    const refresh = () => {
      if (!document.hidden) void loadPaper(contestId, false);
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      isCurrent = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [contestId, showToast]);

  // Load existing answers on mount
  useEffect(() => {
    let isCurrent = true;

    if (!contestId) {
      return () => {
        isCurrent = false;
      };
    }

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
  }, [contestId, request, showToast]);

  return {
    savedVersions,
    loadingAnswers: savedVersions === null,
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
