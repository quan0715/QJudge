import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getContestStandings } from "@/infrastructure/api/repositories";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useToast } from "@/shared/contexts/ToastContext";
import { Button, SkeletonBlock } from "@/shared/ui/kit";
import StudentStandingsTable from "../exam/StudentStandingsTable";
export function ExamStandingsPanel({ contestId }: { contestId: string }) {
  const { user } = useAuth();
  const { t } = useTranslation("contest");
  const { showToast } = useToast();
  const query = useQuery({
    queryKey: ["examWorkspaceStandings", contestId, user?.id],
    queryFn: () => getContestStandings(contestId, "student"),
    refetchInterval: ({ state }) => state.data?.rows.some(row =>
      Object.values(row.problems).some(cell => cell.pending)
    ) ? 5000 : false,
  });
  useEffect(() => {
    if (query.isError) showToast({kind:"error", title:t("workspace.standings.failed")});
  }, [query.isError, showToast, t]);
  if (query.isPending) return <SkeletonBlock />;
  if (query.isError) return <Button onClick={() => void query.refetch()}>{t("common:button.retry")}</Button>;
  if (!query.data?.rows.length) return <p>{t("workspace.standings.empty")}</p>;
  return <StudentStandingsTable data={query.data} currentUserId={user ? String(user.id) : undefined} />;
}
