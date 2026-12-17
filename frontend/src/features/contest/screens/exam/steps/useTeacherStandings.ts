import { useQuery } from "@tanstack/react-query";
import { getContestStandings } from "@/infrastructure/api/repositories/contest.repository";
import type { ContestDetail } from "@/core/entities/contest.entity";

export function useTeacherStandings(contest: ContestDetail | null | undefined, live = false) {
  return useQuery({
    queryKey: ["contestStandings", contest?.id, contest?.currentUserRole, !!contest?.automaticResults && !!contest?.resultsPublished],
    queryFn: () => getContestStandings(contest!.id),
    enabled: Boolean(contest?.id) && contest?.contestType === "coding",
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchInterval: live ? 10000 : false,
    retry: false,
  });
}
