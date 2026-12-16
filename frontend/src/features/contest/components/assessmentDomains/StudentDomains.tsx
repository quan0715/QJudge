import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getMyDomainResults } from "@/infrastructure/api/repositories/assessmentDomain.repository";
import { Button } from "@popcornt/ui";
import { useDomainTheme } from "./useDomainTheme";
import { StudentExamSection } from "../workspace/overview/StudentExamFrame";
import { DomainChart } from "./DomainChart";
import styles from "./Domains.module.scss";

export function StudentDomains({ contestId, published }: { contestId: string; published: boolean }) {
  const { t } = useTranslation("contest");
  const theme = useDomainTheme();
  const report = useQuery({
    queryKey: ["my-domain-results", contestId, published],
    queryFn: () => getMyDomainResults(contestId),
    gcTime: 0,
    retry: false,
  });
  if (report.isError) return <Button {...theme} onClick={() => void report.refetch()}>{t("domains.retry")}</Button>;
  if (!report.data?.length || report.isFetching) return null;
  const missing = report.data.filter(row => row.rate == null);
  return <StudentExamSection id="domains" title={t("domains.performance")}>
    <div {...theme}>
      {missing.length < report.data.length && <DomainChart rows={report.data} personal />}
      {missing.length > 0 && <p className={styles.dim}>{t("domains.ungraded")} · {missing.map(row => row.name).join("、")}</p>}
    </div>
  </StudentExamSection>;
}
