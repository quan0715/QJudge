import { createContext } from "react";
import type { ContestDetail, ScoreboardData } from "@/core/entities/contest.entity";
import type { useExamRuntimeState } from "../hooks/useExamRuntimeState";

export interface ContestContextType {
  runtime: ReturnType<typeof useExamRuntimeState>;
  contest: ContestDetail | null;
  loading: boolean;
  error: string | null;
  scoreboardData: ScoreboardData | null;
  refreshContest: () => Promise<void>;
  refreshStandings: () => Promise<void>;
}

const ContestContext = createContext<ContestContextType | undefined>(undefined);

export default ContestContext;
