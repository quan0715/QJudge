import { useCallback, useEffect, useRef, useState } from "react";
import { getAllExamAnswersForGrading } from "@/infrastructure/api/repositories/examAnswers.repository";

type AnswerCounts = { total: number; graded: number };
interface Snapshot {
  contestId: string;
  status: "loading" | "loaded" | "error";
  counts?: Map<string, AnswerCounts>;
}

export function useEditorImpactData(contestId?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const request = useRef(0);

  const refresh = useCallback(() => {
    if (!contestId) return;
    const version = ++request.current;
    setSnapshot({ contestId, status: "loading" });
    void getAllExamAnswersForGrading(contestId).then(({ data }) => {
      if (request.current !== version) return;
      // Regrading includes answers from students who have left the roster.
      const counts = new Map<string, AnswerCounts>();
      for (const { questionId, score } of data) {
        const count = counts.get(questionId) ?? { total: 0, graded: 0 };
        count.total += 1;
        if (score != null) count.graded += 1;
        counts.set(questionId, count);
      }
      setSnapshot({ contestId, status: "loaded", counts });
    }).catch((error) => {
      if (request.current !== version) return;
      setSnapshot({ contestId, status: "error" });
      console.error("[useEditorImpactData] Failed to load answer counts:", error);
    });
  }, [contestId]);

  useEffect(() => {
    refresh();
    return () => { request.current += 1; };
  }, [refresh]);

  const current = snapshot?.contestId === contestId ? snapshot : undefined;
  const counts = current?.counts;
  const getCounts = useCallback((questionId: string) => {
    if (!counts) return undefined;
    return counts.get(questionId) ?? { total: 0, graded: 0 };
  }, [counts]);
  return { getCounts, status: current?.status ?? "idle", refresh };
}
