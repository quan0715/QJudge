import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { PageHeader } from "@/shared/ui/kit";
import { formatDate } from "@/shared/utils/format";

export function ExamHeader({ contest, count, actions }: { contest: ContestDetail; count: number; actions: ReactNode }) {
  const { t } = useTranslation("contest");
  return <PageHeader title={contest.name} actions={actions} meta={[
    t("examWorkspace.types." + contest.contestType),
    [contest.startTime, contest.endTime].filter(Boolean).map((date) => formatDate(date, { includeSeconds: false })).join(" – "),
    t("examWorkspace.participants", { count }),
  ].filter(Boolean).join(" · ")} />;
}
