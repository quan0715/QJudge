import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { FC, ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, SkeletonBlock } from "@/shared/ui/kit";
import { PaperCardHeader } from "../../components/workspace/ExamCardHeader";
import { useRegisterExamHandIn } from "../../components/workspace/ExamHandIn";
import { CodingAnswerCard } from "../../components/coding/CodingAnswerCard";
import { CodingStatement } from "../../components/coding/CodingStatement";
import { getContest } from "@/infrastructure/api/repositories";
import { getExamPaper } from "@/infrastructure/api/repositories/examPaper.repository";
import { getContestProblem } from "@/infrastructure/api/repositories/contestProblems.repository";
import { exitFullscreen, isFullscreen } from "@/infrastructure/browser/fullscreen";
import {
  getClassroomContestAdminPath,
  getExamPreviewReceiptPath,
} from "@/features/contest/domain/contestRoutePolicy";
import { useCodingRuntimeNavigator } from "@/features/contest/hooks/useCodingRuntimeNavigator";
import { buildPaperQuestionLabels } from "@/features/contest/domain/paperQuestionLabels";
import { buildQuestionPresentationById } from "../../components/exam/questionPresentation";
import ContestProblemSubmissions from "../../components/solver/submissions/ContestProblemSubmissions";
import { ExamQuestionCard } from "../../components/exam/ExamQuestionCard";
import { PaperExamCore } from "../../components/exam/PaperExamCore";
import type { ExamItem } from "../../types/exam.types";
import type { ExamPaperSection, ExamQuestion } from "@/core/entities/contest.entity";
import type { ContestDetail } from "@/core/entities/contest.entity";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import styles from "./StudentExamDemoScreen.module.scss";
import workbenchStyles from "../paperExam/PaperExamAnswering.module.scss";

// The preview keeps its own answered marks; judging states are not shown here.
const PREVIEW_JUDGE_STATUSES = {};

const StudentExamDemoScreen: FC = () => {
  const { t } = useTranslation("contest");
  const navigate = useNavigate();
  const { contestId, classroomId } = useParams<{ contestId: string; classroomId: string }>();

  const [contestState, setContestState] = useState<{
    id: string;
    data: ContestDetail | null;
  } | null>(null);
  const [paperState, setPaperState] = useState<{
    id: string;
    questions: ExamQuestion[];
    sections: ExamPaperSection[];
  } | null>(null);
  const contest = contestId && contestState?.id === contestId ? contestState.data : null;
  const contestLoading = Boolean(contestId && contestState?.id !== contestId);
  const examQuestions = useMemo(
    () => (contestId && paperState?.id === contestId ? paperState.questions : []),
    [contestId, paperState],
  );
  const sections = useMemo(
    () => (contestId && paperState?.id === contestId ? paperState.sections : []),
    [contestId, paperState],
  );
  const loadingQuestions = Boolean(
    contestId && contest?.contestType === "paper_exam" && paperState?.id !== contestId,
  );
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [markedIds, setMarkedIds] = useState<Set<string>>(() => new Set());
  const [syncQuestionId, setSyncQuestionId] = useState<string | null>(null);
  const [problemDetails, setProblemDetails] = useState<Record<string, CodingProblemDetail>>({});
  const [selectedCodingProblemId, setSelectedCodingProblemId] = useState<string | null>(null);
  const loadingProblemIdsRef = useRef<Set<string>>(new Set());

  const items: ExamItem[] = useMemo(() => {
    const codingItems: ExamItem[] = (contest?.problems ?? []).map((p) => ({
      kind: "coding" as const,
      data: p,
    }));

    const questionItems: ExamItem[] = examQuestions.map((q) => ({
      kind: "question" as const,
      data: q,
    }));

    return [...codingItems, ...questionItems].sort((a, b) => {
      const orderA = a.kind === "coding" ? (a.data.order ?? 0) : a.data.order;
      const orderB = b.kind === "coding" ? (b.data.order ?? 0) : b.data.order;
      return orderA - orderB;
    });
  }, [contest?.problems, examQuestions]);

  const questionLabels = useMemo(
    () => buildPaperQuestionLabels(examQuestions),
    [examQuestions],
  );
  const singleModePresentationById = useMemo(
    () => buildQuestionPresentationById(sections, "single"),
    [sections],
  );
  const allModePresentationById = useMemo(
    () => buildQuestionPresentationById(sections, "all"),
    [sections],
  );

  const answeredIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, value] of Object.entries(answers)) {
      if (value !== undefined && value !== null && value !== "") {
        if (Array.isArray(value) && value.length === 0) continue;
        ids.add(id);
      }
    }
    return ids;
  }, [answers]);

  useEffect(() => {
    if (!contestId) return;
    let cancelled = false;
    getContest(contestId)
      .then((c) => {
        if (!cancelled) setContestState({ id: contestId, data: c ?? null });
      })
      .catch(() => {
        if (!cancelled) setContestState({ id: contestId, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [contestId]);

  useEffect(() => {
    if (!contestId || contest?.contestType !== "paper_exam") return;
    let cancelled = false;
    getExamPaper(contestId)
      .then((paper) => {
        if (!cancelled) {
          setPaperState({
            id: contestId,
            questions: paper.questions,
            sections: paper.sections,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPaperState({ id: contestId, questions: [], sections: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [contestId, contest?.contestType]);

  useEffect(() => {
    if (!contestId || items.length === 0) return;

    for (const item of items) {
      if (item.kind !== "coding") continue;
      const pid = item.data.problemId;
      if (problemDetails[pid]) continue;
      if (loadingProblemIdsRef.current.has(pid)) continue;
      loadingProblemIdsRef.current.add(pid);

      getContestProblem(contestId, item.data.id).then((detail) => {
        if (detail) {
          setProblemDetails((prev) => ({ ...prev, [pid]: detail }));
        }
      }).finally(() => {
        loadingProblemIdsRef.current.delete(pid);
      });
    }
  }, [contestId, items, problemDetails]);

  const handleAnswerChange = useCallback((questionId: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }, []);

  const toggleMark = useCallback((id: string) => {
    setMarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleBack = useCallback(() => {
    if (isFullscreen()) {
      void exitFullscreen().catch(() => {});
    }
    if (classroomId && contestId) {
      navigate(`${getClassroomContestAdminPath(classroomId, contestId)}/publish`);
      return;
    }
    navigate("/classrooms");
  }, [navigate, classroomId, contestId]);

  const codingProblems = useMemo(
    () => [...(contest?.problems ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [contest?.problems],
  );
  const activeCodingProblem = codingProblems.find(
    (problem) => problem.id === selectedCodingProblemId,
  ) ?? codingProblems[0];
  const activeCodingProblemDetail = activeCodingProblem
    ? problemDetails[activeCodingProblem.problemId]
    : undefined;

  const solvedIds = useMemo(() => new Set(codingProblems.filter((p) => problemDetails[p.problemId]?.isSolved).map((p) => p.id)), [codingProblems, problemDetails]);
  useCodingRuntimeNavigator(contest?.contestType === "coding" ? codingProblems : [], activeCodingProblem?.id, solvedIds, setSelectedCodingProblemId, PREVIEW_JUDGE_STATUSES);

  const canPreviewSubmit = Boolean(
    contest &&
      !contestLoading &&
      !loadingQuestions &&
      (contest.contestType === "coding"
        ? codingProblems.length > 0 && !!activeCodingProblem && !!activeCodingProblemDetail
        : items.length > 0),
  );

  useRegisterExamHandIn(canPreviewSubmit && classroomId && contestId ? {
    receiptPath: getExamPreviewReceiptPath(classroomId, contestId),
    submit: async () => {
      if (isFullscreen()) await exitFullscreen().catch(() => {});
      return true;
    },
    jumpTo: id => contest?.contestType === "coding" ? setSelectedCodingProblemId(id) : setSyncQuestionId(id),
    items: () => items.map(item => ({
      id:item.data.id, label:item.kind === "coding" ? item.data.label : questionLabels.get(item.data.id)?.label ?? "",
      state:markedIds.has(item.data.id) ? "marked" : answeredIds.has(item.data.id) || solvedIds.has(item.data.id) ? "answered" : "unanswered",
    })),
  } : null);

  const syncIndex = useMemo(() => {
    if (!syncQuestionId || items.length === 0) return null;
    const index = items.findIndex(
      (item) => item.kind === "question" && item.data.id === syncQuestionId,
    );
    return index >= 0 ? index : null;
  }, [items, syncQuestionId]);

  const handleActiveIndexChange = useCallback((_prevIndex: number, nextIndex: number) => {
    const nextItem = items[nextIndex];
    if (nextItem?.kind === "question") {
      setSyncQuestionId(nextItem.data.id);
    }
  }, [items]);

  const renderItem = useCallback(
    (item: ExamItem, index: number, mode: "single" | "all", footer?: ReactNode) => {
      if (item.kind === "question") {
        const presentation =
          mode === "single"
            ? singleModePresentationById.get(item.data.id)
            : allModePresentationById.get(item.data.id);
        const label = questionLabels.get(item.data.id);
        return (
          <ExamQuestionCard
            layout="answer"
            footer={footer}
            question={item.data}
            group={presentation?.group}
            showGroupStem={presentation?.showGroupStem ?? false}
            index={index}
            displayLabel={label?.label}
            groupLabel={label?.groupLabel}
            answer={answers[item.data.id]}
            onAnswerChange={handleAnswerChange}
            isMarked={markedIds.has(item.data.id)}
            onToggleMark={toggleMark}
          />
        );
      }

      const detail = problemDetails[item.data.problemId];
      return detail ? <CodingStatement problem={detail} /> : <SkeletonBlock />;
    },
    [
      allModePresentationById,
      answers,
      handleAnswerChange,
      markedIds,
      problemDetails,
      questionLabels,
      singleModePresentationById,
      toggleMark,
    ]
  );

  if (contestLoading || loadingQuestions) {
    return (
      <div className={styles.centered}>
        <SkeletonBlock />
      </div>
    );
  }

  if (!contest) {
    return (
      <div className={styles.centered}>
        <span>{t("error.contestNotFound")}</span>
      </div>
    );
  }

  if (contest.contestType === "coding") {
    if (codingProblems.length === 0) {
      return (
        <div className={styles.centered}>
          <span>{t("answering.noQuestions")}</span>
          <Button kind="ghost" onClick={handleBack}>{t("studentWorkspace.backSettings")}</Button>
        </div>
      );
    }

    if (!activeCodingProblem || !activeCodingProblemDetail) {
      return (
        <div className={styles.centered}>
          <SkeletonBlock />
        </div>
      );
    }

    return (
            <CodingAnswerCard
              points={activeCodingProblem.maxScore}
              key={activeCodingProblem.id}
              testOnly
              problem={activeCodingProblemDetail}
              problemLabel={activeCodingProblem.label}
              contestId={contest.id}
              disableCopy={contest.cheatDetectionEnabled}
              renderSubmissions={() => (
                <ContestProblemSubmissions
                  contestId={contest.id}
                  codingProblemId={activeCodingProblem.problemId}
                />
              )}
            />
    );
  }

  if (items.length === 0) {
    return (
      <div className={styles.centered}>
        <span>{t("answering.noQuestions")}</span>
        <Button kind="ghost" onClick={handleBack}>{t("studentWorkspace.backSettings")}</Button>
      </div>
    );
  }

  return (
    <>
      <PaperExamCore
        items={items}
        answeredIds={answeredIds}
        markedIds={markedIds}
        styles={workbenchStyles}
        syncIndex={syncIndex}
        renderItem={renderItem}
        onActiveIndexChange={handleActiveIndexChange}
        workbench
        externalNavigator
        showToolbar={false}
        overviewLabel="返回準備頁"
        onSelectOverview={handleBack}
        renderHeader={(item,index,select) => item.kind === "question" && <PaperCardHeader preview question={item.data}
          label={questionLabels.get(item.data.id)?.label ?? String(index+1)} index={index} total={items.length}
          select={select} marked={markedIds.has(item.data.id)} toggle={() => toggleMark(item.data.id)} />}
      />
    </>
  );
};

export default StudentExamDemoScreen;
