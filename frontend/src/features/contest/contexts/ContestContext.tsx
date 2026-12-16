import React, {
  lazy,
  Suspense,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import type { ReactNode } from "react";
import { PageLoading } from "@/shared/ui/PageLoading";
import { useParams } from "react-router-dom";
import {
  getContest,
  getContestStandings,
} from "@/infrastructure/api/repositories";
import type {
  ContestDetail,
  ScoreboardData,
} from "@/core/entities/contest.entity";
import { useExamRuntimeState, mergeExamRuntimeState } from "../hooks/useExamRuntimeState";
import { useExamRehearsal } from "./ExamRehearsal";
import { IntegrityUploadProvider } from "./IntegrityUploadProvider";
import ContestContext, { type ContestContextType } from "./ContestValueContext";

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

  // Core state
  const [contest, setContest] = useState<ContestDetail | null>(
    initialContest || null
  );
  const [loading, setLoading] = useState(!initialContest);
  const [error, setError] = useState<string | null>(null);

  // Standings state
  const [scoreboardData, setScoreboardData] = useState<ScoreboardData | null>(
    initialScoreboardData || null
  );

  const ownRuntime = useExamRuntimeState(
    !externalRuntime && enableRuntimePolling && contest?.hasJoined
      ? contestId
      : undefined,
  );
  const runtime = externalRuntime ?? ownRuntime;
  const refreshRuntime = runtime.refresh;
  const currentContest = useMemo(() => mergeExamRuntimeState(contest, runtime.state, runtime.confirmedStatus), [contest, runtime.state, runtime.confirmedStatus]);

  const fetchContest = useCallback(async () => {
    if (!contestId) {
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const data = await getContest(contestId, rehearsal);
      setContest(data || null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load contest";
      setError(message);
      setContest(null);
    }
  }, [contestId, rehearsal]);

  const canViewStandings = contest?.permissions?.canViewFullScoreboard;
  const refreshStandings = useCallback(async () => {
    if (!contestId || !canViewStandings) return;
    try {
      setScoreboardData(await getContestStandings(contestId));
    } catch (err) {
      console.error("Failed to fetch standings:", err);
    }
  }, [contestId, canViewStandings]);

  const refreshContest = useCallback(async () => {
    if (onRefresh) {
      await onRefresh();
      return;
    }
    await fetchContest();
    void refreshRuntime();
  }, [onRefresh, fetchContest, refreshRuntime]);

  // Sync with initialContest from parent
  useEffect(() => {
    if (initialContest !== undefined) {
      setContest(initialContest);
      setLoading(false);
    }
  }, [initialContest]);

  // Sync with initialScoreboardData from parent
  useEffect(() => {
    if (initialScoreboardData !== undefined) {
      setScoreboardData(initialScoreboardData);
    }
  }, [initialScoreboardData]);

  // Initial fetch if no initialContest provided
  useEffect(() => {
    if (initialContest === undefined && contestId) {
      const init = async () => {
        setLoading(true);
        await fetchContest();
        setLoading(false);
      };
      void init();
    }
  }, [contestId, initialContest, fetchContest]);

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

export const useContest = (): ContestContextType => {
  const context = useContext(ContestContext);
  if (context === undefined) {
    throw new Error("useContest must be used within a ContestProvider");
  }
  return context;
};

export default ContestContext;
