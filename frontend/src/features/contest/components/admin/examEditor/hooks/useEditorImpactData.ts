import { useCallback, useEffect, useReducer, useState } from "react";
import { getAllExamAnswersForGrading } from "@/infrastructure/api/repositories/examAnswers.repository";

type AnswerCounts = { total: number; graded: number };
interface Snapshot {
  contestId: string;
  revision: number;
  status: "loaded" | "error";
  counts?: Map<string, AnswerCounts>;
}

export function useEditorImpactData(contestId?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    if (!contestId) return;
    let active = true;
    void getAllExamAnswersForGrading(contestId).then(({ data }) => {
      if (!active) return;
      // Regrading includes answers from students who have left the roster.
      const counts = new Map<string, AnswerCounts>();
      for (const { questionId, score } of data) {
        const count = counts.get(questionId) ?? { total: 0, graded: 0 };
        count.total += 1;
        if (score != null) count.graded += 1;
        counts.set(questionId, count);
      }
      setSnapshot({ contestId, revision, status: "loaded", counts });
    }).catch((error) => {
      if (!active) return;
      setSnapshot({ contestId, revision, status: "error" });
      console.error("[useEditorImpactData] Failed to load answer counts:", error);
    });
    return () => { active = false; };
  }, [contestId, revision]);

  const current = snapshot?.contestId === contestId && snapshot?.revision === revision ? snapshot : undefined;
  const counts = current?.counts;
  const getCounts = useCallback((questionId: string) => {
    if (!counts) return undefined;
    return counts.get(questionId) ?? { total: 0, graded: 0 };
  }, [counts]);
  return { getCounts, status: current?.status ?? (contestId ? "loading" : "idle"), refresh };
}
