import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import {
  getContestParticipants,
  getExamEventFeed,
} from "@/infrastructure/api/repositories";
import type {
  ContestParticipant,
  EventFeedItem,
} from "@/core/entities/contest.entity";

interface ContestAdminContextType {
  participants: ContestParticipant[];
  participantsLoaded: boolean;
  participantsStale: boolean;
  eventFeed: EventFeedItem[];
  /** True only during the first automatic load; false once data has arrived at least once. */
  initialLoading: boolean;
  isRefreshing: boolean;
  refreshParticipants: () => Promise<void>;
  refreshAdminData: () => Promise<void>;
}

const ContestAdminContext = createContext<ContestAdminContextType | undefined>(
  undefined
);

/**
 * Skip state updates when polling returns a list that's structurally
 * identical to what we already hold. We compare the volatile fields the UI
 * actually reads so background polls don't trigger noisy re-renders.
 */
const sameLiveMonitoringSources = (
  a?: ContestParticipant["liveMonitoringSources"],
  b?: ContestParticipant["liveMonitoringSources"],
): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

const sameParticipantSnapshot = (
  prev: ContestParticipant[],
  next: ContestParticipant[],
): boolean => {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.userId !== b.userId ||
      a.examStatus !== b.examStatus ||
      a.patrolEventId !== b.patrolEventId ||
      a.checkInState !== b.checkInState || a.checkOutState !== b.checkOutState ||
      a.displayName !== b.displayName ||
      a.connectionStatus !== b.connectionStatus ||
      a.liveMonitoringOnline !== b.liveMonitoringOnline ||
      a.liveMonitoringStatus !== b.liveMonitoringStatus ||
      a.score !== b.score ||
      a.violationCount !== b.violationCount ||
      a.lockReason !== b.lockReason ||
      a.submitReason !== b.submitReason ||
      !sameLiveMonitoringSources(a.liveMonitoringSources, b.liveMonitoringSources)
    ) {
      return false;
    }
  }
  return true;
};

interface ContestAdminProviderProps {
  children: ReactNode;
  contestId?: string;
  autoLoad?: boolean;
  /** Only panels that consume the whole-contest journal opt in. */
  loadEvents?: boolean;
}

export const ContestAdminProvider = (props: ContestAdminProviderProps) => {
  const params = useParams<{ contestId: string }>();
  const contestId = props.contestId || params.contestId;
  return <AdminDataProvider key={contestId} {...props} contestId={contestId} />;
};

const AdminDataProvider = ({
  children,
  contestId,
  autoLoad = true,
  loadEvents = false,
}: ContestAdminProviderProps) => {
  const rosterRequests = useRef({ issued: 0, settled: 0 });
  const [participantsStale, setParticipantsStale] = useState(false);
  const [participantsLoaded, setParticipantsLoaded] = useState(false);
  const [participants, setParticipants] = useState<ContestParticipant[]>([]);
  const [eventFeed, setEventFeed] = useState<EventFeedItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshParticipants = useCallback(async () => {
    if (!contestId) return;

    const request = ++rosterRequests.current.issued;
    try {
      const participantsData = await getContestParticipants(contestId);
      if (request < rosterRequests.current.settled) return;
      rosterRequests.current.settled = request;
      setParticipantsStale(false);
      setParticipantsLoaded(true);
      setParticipants((prev) =>
        sameParticipantSnapshot(prev, participantsData) ? prev : participantsData,
      );
    } catch (err) {
      if (request < rosterRequests.current.settled) return;
      rosterRequests.current.settled = request;
      setParticipantsStale(true);
      console.error("Failed to fetch contest participants:", err);
    }
  }, [contestId]);

  const refreshExamEvents = useCallback(async () => {
    if (!contestId) return;

    try {
      setEventFeed(await getExamEventFeed(contestId));
    } catch (err) {
      console.error("Failed to fetch contest exam events:", err);
    }
  }, [contestId]);

  const refreshAdminData = useCallback(async () => {
    if (!contestId) return;

    setIsRefreshing(true);
    try {
      // Only refresh the journal when the current panel consumes it.
      await Promise.all([refreshParticipants(), ...(loadEvents ? [refreshExamEvents()] : [])]);
    } finally {
      setIsRefreshing(false);
    }
  }, [contestId, loadEvents, refreshExamEvents, refreshParticipants]);

  useEffect(() => {
    if (!autoLoad || !contestId) return;
    void refreshParticipants().finally(() => setInitialLoading(false));
  }, [autoLoad, contestId, refreshParticipants]);

  useEffect(() => {
    if (autoLoad && loadEvents && contestId) void refreshExamEvents();
  }, [autoLoad, loadEvents, contestId, refreshExamEvents]);

  const value = useMemo(
    () => ({
      participants,
      participantsLoaded,
      participantsStale,
      eventFeed,
      initialLoading,
      isRefreshing,
      refreshParticipants,
      refreshAdminData,
    }),
    [
      participants,
      participantsLoaded,
      participantsStale,
      eventFeed,
      initialLoading,
      isRefreshing,
      refreshParticipants,
      refreshAdminData,
    ]
  );

  return (
    <ContestAdminContext.Provider value={value}>
      {children}
    </ContestAdminContext.Provider>
  );
};

export const useContestAdmin = (): ContestAdminContextType => {
  const context = useContext(ContestAdminContext);
  if (context === undefined) {
    throw new Error(
      "useContestAdmin must be used within a ContestAdminProvider"
    );
  }
  return context;
};

export default ContestAdminContext;
