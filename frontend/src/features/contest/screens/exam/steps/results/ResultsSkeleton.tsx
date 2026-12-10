import { ChartColumn, UserMultiple } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { ResultsHero } from "./ResultsHero";
import { StudentListSkeleton } from "./StudentList";
import { GRADE_LEGEND } from "./resultsView";
import styles from "./Results.module.scss";

const noop = () => {};

/** The results page as it first appears: the same lead and list, with rolling digits and placeholders until the scores load. */
export function ResultsSkeleton() {
  const { t } = useTranslation("contest");
  return (
    <div className={styles.page}>
      <ResultsHero kicker={t("examWorkspace.results.classAverage")} viewsLabel={t("examWorkspace.results.views")}
        views={[
          { key: "students", label: t("examWorkspace.results.studentsDashboard"), icon: UserMultiple, pressed: true, onSelect: noop },
          { key: "questions", label: t("examWorkspace.results.questionsDashboard"), icon: ChartColumn, pressed: false, onSelect: noop },
        ]}
        value={null} suffix="" loading chart={null} chartTitle={t("examWorkspace.results.totalDistribution")}
        legend={GRADE_LEGEND.map(([grade, key]) => ({ grade, label: t(key), count: "" }))}
        stats={["median", "highest", "lowest"].map((key) => ({ label: t("examWorkspace.results." + key), value: "" }))} />
      <section className={styles.lower} aria-busy>
        <StudentListSkeleton />
      </section>
    </div>
  );
}
