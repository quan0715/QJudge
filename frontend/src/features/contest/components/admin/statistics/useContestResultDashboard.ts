import { useContext, useEffect, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { getExamDashboardSummary } from "@/infrastructure/api/repositories/exam.repository";

interface ResultSummary {
  averageScore: number;
  medianScore: number;
  maxTotalScore: number;
}

export function useContestResultDashboard(contestId: string | undefined, refreshKey = 0) {
  const [summary, setSummary] = useState<ResultSummary>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hydratedContestId = useRef<string | null>(null);
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    let active = true;
    const sameContest = hydratedContestId.current === contestId;
    setError(null);
    if (!sameContest) {
      setSummary(undefined);
      hydratedContestId.current = null;
    }
    setLoading(Boolean(contestId) && !sameContest);
    if (!contestId) return;

    async function load(id: string) {
      try {
        const response = queryClient
          ? await queryClient.fetchQuery({
              queryKey: ["exam-dashboard-summary", id],
              queryFn: () => getExamDashboardSummary(id),
              staleTime: refreshKey > 0 ? 0 : 20_000,
            })
          : await getExamDashboardSummary(id);
        if (!active) return;
        setSummary({
          averageScore: response.summary.average_score,
          medianScore: response.summary.median_score,
          maxTotalScore: response.summary.max_total_score,
        });
        hydratedContestId.current = id;
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load(contestId);
    return () => {
      active = false;
    };
  }, [contestId, queryClient, refreshKey]);

  return { summary, loading, error };
}
