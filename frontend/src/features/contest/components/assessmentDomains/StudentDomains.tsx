import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getMyDomainResults } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button } from "@/shared/ui/kit";
import { StudentExamSection } from "../workspace/overview/StudentExamFrame";
import { DomainBreakdown } from "./DomainChart";

export function StudentDomains({ contestId, published }: { contestId: string; published: boolean }) {
  const { t } = useTranslation("contest");
  const report = useQuery({
    queryKey: ["my-domain-results", contestId, published],
    queryFn: () => getMyDomainResults(contestId),
    gcTime: 0,
    retry: false,
  });
  if (report.isError) return <Button onClick={() => void report.refetch()}>{t("domains.retry")}</Button>;
  if (!report.data?.length || report.isFetching) return null;
  return <StudentExamSection id="domains" title={t("domains.performance")}>
    <DomainBreakdown rows={report.data} />
  </StudentExamSection>;
}
