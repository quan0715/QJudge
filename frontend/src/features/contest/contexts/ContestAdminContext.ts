import { createContext, useContext } from "react";
import type { ContestParticipant, EventFeedItem } from "@/core/entities/contest.entity";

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
