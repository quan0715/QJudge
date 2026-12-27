import React, { lazy, Suspense, useState, useEffect, useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useParams } from "react-router-dom";
import { getContest, getContestStandings } from "@/infrastructure/api/repositories";
import type { ContestDetail, ScoreboardData } from "@/core/entities/contest.entity";
import { useExamRuntimeState, mergeExamRuntimeState } from "../hooks/useExamRuntimeState";
import { useExamRehearsal } from "./ExamRehearsal";
import { IntegrityUploadProvider } from "./IntegrityUploadProvider";
import ContestContext from "./ContestValueContext";

const LazyLiveMonitoringProvider = lazy(() =>
  import("./LiveMonitoringProvider").then((module) => ({
    default: module.LiveMonitoringProvider,
  })),
);

interface ContestProviderProps {
  runtime?: ReturnType<typeof useExamRuntimeState>;
  enableRuntimePolling?: boolean;
  children: ReactNode;
  contestId?: string;
  /** Optional: provide initial contest data to avoid duplicate fetch */
  initialContest?: ContestDetail | null;
  /** Optional: provide initial scoreboard data to avoid duplicate fetch */
  initialScoreboardData?: ScoreboardData | null;
  /** Optional: external refresh function from parent */
  onRefresh?: () => Promise<void>;
  /** Precheck must not create a publisher before the answering surface mounts. */
  enableLiveMonitoring?: boolean;
}

export const ContestProvider: React.FC<ContestProviderProps> = ({
  children,
  contestId: propContestId,
  initialContest,
  initialScoreboardData,
  onRefresh,
  runtime: externalRuntime,
  enableRuntimePolling = true,
  enableLiveMonitoring = true,
}) => {
  const rehearsal = !!useExamRehearsal();
  const params = useParams<{ contestId?: string }>();
  const contestId = propContestId || params.contestId;

  // Scope fetched data to this route and the parent snapshot it refreshed.
  const request = useMemo(() => ({ contestId, initialContest, rehearsal }), [contestId, initialContest, rehearsal]);
  const [result, setResult] = useState<{
    request: typeof request;
    contest: ContestDetail | null;
    error?: string;
  }>();
  const current = result?.request === request ? result : undefined;
  const contest = current ? current.contest : initialContest ?? null;
  const loading = initialContest === undefined && !!contestId && !current;
  const error = current?.error ?? null;

  const standingsRequest = useMemo(() => ({ contestId, initialScoreboardData }), [contestId, initialScoreboardData]);
  const [standings, setStandings] = useState<{ request: typeof standingsRequest; data: ScoreboardData }>();
  const scoreboardData = standings?.request === standingsRequest ? standings.data : initialScoreboardData ?? null;

  const ownRuntime = useExamRuntimeState(
    !externalRuntime && enableRuntimePolling && contest?.hasJoined
      ? contestId
      : undefined,
  );
  const runtime = externalRuntime ?? ownRuntime;
  const refreshRuntime = runtime.refresh;
  const currentContest = useMemo(() => mergeExamRuntimeState(contest, runtime.state, runtime.confirmedStatus), [contest, runtime.state, runtime.confirmedStatus]);

  const activeRequest = React.useRef(request);
  React.useLayoutEffect(() => { activeRequest.current = request; }, [request]);
  const fetchContest = useCallback(() => {
    if (!request.contestId) return;
    return getContest(request.contestId, request.rehearsal).then((data) => {
      if (activeRequest.current !== request) return;
      setResult({ request, contest: data ?? null });
    }).catch((err: unknown) => {
      if (activeRequest.current !== request) return;
      setResult({ request, contest: null, error: err instanceof Error ? err.message : "Failed to load contest" });
    });
  }, [request]);

  useEffect(() => {
    if (initialContest === undefined) void fetchContest();
  }, [initialContest, fetchContest]);

  const canViewStandings = contest?.permissions?.canViewFullScoreboard;
  const refreshStandings = useCallback(async () => {
    if (!standingsRequest.contestId || !canViewStandings) return;
    try {
      const data = await getContestStandings(standingsRequest.contestId);
      if (activeRequest.current.contestId !== standingsRequest.contestId) return;
      setStandings({ request: standingsRequest, data });
    } catch (err) {
      console.error("Failed to fetch standings:", err);
    }
  }, [standingsRequest, canViewStandings]);

  const refreshContest = useCallback(async () => {
    if (onRefresh) {
      await onRefresh();
      return;
    }
    await fetchContest();
    void refreshRuntime();
  }, [onRefresh, fetchContest, refreshRuntime]);

  const value = useMemo(
    () => ({
      contest: currentContest,
      runtime,
      loading,
      error,
      scoreboardData,
      refreshContest,
      refreshStandings,
    }),
    [
      currentContest,
      runtime,
      loading,
      error,
      scoreboardData,
      refreshContest,
      refreshStandings,
    ]
  );

  const contestContent = (
    <IntegrityUploadProvider contestId={contestId ?? ""} runtimeState={runtime.state}>
      {children}
    </IntegrityUploadProvider>
  );

  return (
    <ContestContext.Provider value={value}>
      {enableLiveMonitoring ? (
        <Suspense fallback={<PageLoading />}>
          <LazyLiveMonitoringProvider contestId={contestId ?? ""} runtimeState={runtime.state}>
            {contestContent}
          </LazyLiveMonitoringProvider>
        </Suspense>
      ) : (
        contestContent
      )}
    </ContestContext.Provider>
  );
};
