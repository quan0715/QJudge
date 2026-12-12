import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
/**
 * Data hook for exam grading.
 * Fetches real data from API.
 */
import {
  useState,
  useMemo,
  useCallback,
  useEffect,
  useContext,
  useRef,
} from "react";
import { useParams } from "react-router-dom";
import { QueryClientContext } from "@tanstack/react-query";
import {
  getAllExamAnswersForGrading,
  gradeExamAnswer,
} from "@/infrastructure/api/repositories/examAnswers.repository";
import { getExamQuestions } from "@/infrastructure/api/repositories/examQuestions.repository";
import type {
  ContestParticipant,
  ExamQuestion,
} from "@/core/entities/contest.entity";
import { hasStartedExam } from "@/core/entities/contest.entity";
import ContestAdminContext from "@/features/contest/contexts/ContestAdminContext";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { isSubjectiveType } from "./gradingTypes";
import { buildGradingRows } from "./buildGradingRows";
import type {
  GradingAnswerRow,
  QuestionProgress,
} from "./gradingTypes";

function groupAnswers(answers: GradingAnswerRow[], key: "studentId" | "questionId") {
  const groups = new Map<string, GradingAnswerRow[]>();
  for (const answer of answers) {
    const group = groups.get(answer[key]);
    if (group) group.push(answer);
    else groups.set(answer[key], [answer]);
  }
  return groups;
}

interface UseGradingDataOptions {
  participantsOverride?: ContestParticipant[];
  refetchOnParticipantsChange?: boolean;
}

export function useGradingData(options: UseGradingDataOptions = {}) {
  const { contestId } = useParams<{ contestId: string }>();
  const queryClient = useContext(QueryClientContext);
  const contestAdminContext = useContext(ContestAdminContext);
  const participants = useMemo(
    () => options.participantsOverride ?? contestAdminContext?.participants ?? [],
    [options.participantsOverride, contestAdminContext?.participants],
  );
  const refetchOnParticipantsChange =
    options.refetchOnParticipantsChange ?? true;
  const { contest } = useContest();

  const [answers, setAnswers] = useState<GradingAnswerRow[]>([]);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [loading, setLoading] = useState(true);

  // Build participant map
  const participantMap = useMemo(() => {
    const map = new Map<string, { username: string; displayName: string }>();
    for (const p of participants) {
      map.set(String(p.userId), {
        username: p.username,
        displayName: p.displayName ?? p.username,
      });
    }
    return map;
  }, [participants]);
  const participantMapRef = useRef(participantMap);
  useEffect(() => {
    participantMapRef.current = participantMap;
  }, [participantMap]);

  const isPaperExam = Boolean(contestId) && contest?.contestType === "paper_exam";
  const scopeRef = useRef({ contestId, isPaperExam });
  if (scopeRef.current.contestId !== contestId || scopeRef.current.isPaperExam !== isPaperExam) {
    scopeRef.current = { contestId, isPaperExam };
  }
  const loadSequence = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const questionRequestRef = useRef<{
    scope: typeof scopeRef.current;
    promise: Promise<ExamQuestion[]>;
    settled: boolean;
  } | null>(null);
  const rowsRequestRef = useRef<{
    scope: typeof scopeRef.current;
    promise: Promise<GradingAnswerRow[]>;
  } | null>(null);

  /** Poll scores without reloading unchanged definitions or overlapping reads. */
  const loadRows = useCallback((refreshQuestions = false, forceFetch = false): Promise<GradingAnswerRow[]> => {
    if (scopeRef.current.contestId !== contestId || scopeRef.current.isPaperExam !== isPaperExam) return Promise.resolve([]);
    const scope = scopeRef.current;
    if (!contestId || !isPaperExam) {
      setAnswers([]);
      setQuestions([]);
      return Promise.resolve([]);
    }
    const pending = rowsRequestRef.current;
    if (!refreshQuestions && !forceFetch && pending?.scope === scope) return pending.promise;
    const sequence = ++loadSequence.current;
    let definition = questionRequestRef.current;
    if (!definition || definition.scope !== scope || (refreshQuestions && definition.settled)) {
      const promise = queryClient
        ? queryClient.fetchQuery({
            queryKey: ["exam-questions", contestId],
            queryFn: () => getExamQuestions(contestId),
            staleTime: forceFetch ? 0 : 15_000,
          })
        : getExamQuestions(contestId);
      const request = { scope, promise, settled: false };
      request.promise = request.promise.then((value) => {
        request.settled = true;
        return value;
      }, (error: unknown) => {
        if (questionRequestRef.current === request) questionRequestRef.current = null;
        throw error;
      });
      questionRequestRef.current = request;
      definition = request;
    }
    const questionsPromise = definition.promise;
    const answersPromise = queryClient
      ? queryClient.fetchQuery({
          queryKey: ["exam-answers-grading", contestId],
          queryFn: () => getAllExamAnswersForGrading(contestId),
          staleTime: forceFetch ? 0 : 15_000,
        })
      : getAllExamAnswersForGrading(contestId);
    const promise = (async () => {
      const [{ data: allAnswers }, questions] = await Promise.all([
        answersPromise, questionsPromise,
      ]);
      const sortedQuestions = questions.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const rows = buildGradingRows(allAnswers, questions, participantMapRef.current);
      if (mountedRef.current && scopeRef.current === scope && sequence === loadSequence.current) {
        setQuestions(sortedQuestions);
        setAnswers(rows);
      }
      return rows;
    })().finally(() => {
      if (rowsRequestRef.current?.promise === promise) rowsRequestRef.current = null;
    });
    rowsRequestRef.current = { scope, promise };
    return promise;
  }, [contestId, isPaperExam, queryClient]);

  const reloadAnswers = useCallback(async (mode?: "fresh") => {
    if (mode !== "fresh") return loadRows();
    // A request started before the write can still resolve with the old score.
    // Start the new fetch once React Query has released that request.
    const pending = queryClient?.getQueryCache().find({
      queryKey: ["exam-answers-grading", contestId], exact: true, fetchStatus: "fetching",
    })?.promise;
    if (pending) await Promise.allSettled([pending]);
    return loadRows(false, true);
  }, [contestId, loadRows, queryClient]);

  // Fetch real data
  const fetchData = useCallback(async (forceFetch = false) => {
    const scope = scopeRef.current;
    const current = () => mountedRef.current && scopeRef.current === scope;
    if (!isPaperExam) {
      await loadRows(false, forceFetch);
      if (current()) setLoading(false);
      return;
    }
    setLoading(true);
    const loadingRows = loadRows(true, forceFetch);
    const sequence = loadSequence.current;
    try {
      await loadingRows;
    } catch (err) {
      if (current() && sequence === loadSequence.current) {
        console.error("Failed to fetch grading data:", err);
        setAnswers([]);
        setQuestions([]);
      }
    } finally {
      if (current()) setLoading(false);
    }
  }, [isPaperExam, loadRows]);

  const participantDep = refetchOnParticipantsChange ? participantMap : null;

  useEffect(() => {
    void fetchData();
  }, [fetchData, participantDep]);

  // ── Derived: unique question info (source of truth = question list; fallback = answers) ──
  const questionInfoMap = useMemo(() => {
    const labels = buildPaperQuestionLabels(questions);
    type QuestionInfo = Omit<QuestionProgress, "gradedCount" | "totalAnswers" | "progressPercent" | "isObjective">;
    const map = new Map<string, QuestionInfo>();

    // Always include all questions, even if no answer exists.
    for (let idx = 0; idx < questions.length; idx += 1) {
      const q = questions[idx];
      map.set(q.id, {
        questionId: q.id,
        questionIndex: (q.order ?? idx) + 1,
        questionLabel: labels.get(q.id)?.label,
        questionType: q.questionType,
        prompt: q.prompt ?? "",
        gradingPrompt: q.gradingPrompt,
        maxScore: q.score ?? 0,
        effectiveMaxScore: q.effectiveMaxScore,
        scorePolicy: q.scorePolicy ?? "normal",
        scorePolicyConfig: q.scorePolicyConfig,
      });
    }

    // Backfill orphan answer rows defensively if a question was deleted outside the editor contract.
    for (const a of answers) {
      if (map.has(a.questionId)) continue;
      map.set(a.questionId, {
        questionId: a.questionId,
        questionIndex: a.questionIndex,
        questionLabel: a.questionLabel,
        questionType: a.questionType,
        prompt: a.questionPrompt,
        maxScore: a.maxScore,
      });
    }
    return map;
  }, [questions, answers]);

  const answersByQuestion = useMemo(() => groupAnswers(answers, "questionId"), [answers]);
  const answersByStudent = useMemo(() => groupAnswers(answers, "studentId"), [answers]);

  // ── Derived: per-question progress ──
  const questionProgress = useMemo<QuestionProgress[]>(() => {
    return Array.from(questionInfoMap.values())
      .sort((a, b) => a.questionIndex - b.questionIndex)
      .map((q) => {
        const qAnswers = answersByQuestion.get(q.questionId) ?? [];
        const gradedCount = qAnswers.filter((a) => a.score !== null).length;
        const totalAnswers = qAnswers.length;
        const objective = !isSubjectiveType(q.questionType);
        return {
          ...q,
          totalAnswers,
          gradedCount,
          progressPercent:
            totalAnswers > 0
              ? Math.round((gradedCount / totalAnswers) * 100)
              : 0,
          isObjective: objective,
        };
      });
  }, [questionInfoMap, answersByQuestion]);

  // ── Students who started the exam (unstarted registrations such as TAs or absentees are left out) ──
  const students = useMemo(() => {
    const map = new Map<
      string,
      { studentId: string; username: string; displayName?: string }
    >();
    for (const p of participants) {
      if (!hasStartedExam(p)) continue;
      const id = String(p.userId);
      map.set(id, {
        studentId: id,
        username: p.username,
        displayName: p.displayName ?? p.username,
      });
    }
    // Anyone with an answer took the exam, even if missing from the participant list
    for (const a of answers) {
      if (!map.has(a.studentId)) {
        map.set(a.studentId, {
          studentId: a.studentId,
          username: a.studentUsername,
          displayName: a.studentDisplayName || a.studentUsername,
        });
      }
    }
    return Array.from(map.values());
  }, [participants, answers]);

  // ── Actions ──
  const gradeAnswer = useCallback(
    async (answerId: string, score: number, feedback: string) => {
      if (!contestId) throw new Error("Contest not found");
      await gradeExamAnswer(contestId, answerId, { score, feedback });
      setAnswers((prev) =>
        prev.map((a) =>
          a.id === answerId
            ? {
                ...a,
                score,
                feedback,
                gradedBy: "you",
                gradedAt: new Date().toISOString(),
                isAutoGraded: false,
                isAiGraded: false,
              }
            : a
        )
      );
      void queryClient?.invalidateQueries({ queryKey: ["exam-answers-grading", contestId] });
      void queryClient?.invalidateQueries({ queryKey: ["exam-dashboard-summary", contestId] });
    },
    [contestId, queryClient]
  );

  const refreshData = useCallback(() => {
    void fetchData(true);
  }, [fetchData]);

  return {
    answers,
    answersByQuestion,
    answersByStudent,
    questionProgress,
    students,
    gradeAnswer,
    refreshData,
    /** Background refresh: returns the latest rows and never shows the loading screen. */
    reloadAnswers,
    loading,
  };
}
