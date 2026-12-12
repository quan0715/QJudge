import { useTranslation } from "react-i18next";
import { ArrowRight } from "@carbon/icons-react";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { candidateEnd } from "../../domain/individualTiming";
import styles from "./ExamInfoPanel.module.scss";

export function ExamInfoPanel({ contest, onStartTour }: { contest: ContestDetail; onStartTour?: () => void }) {
  const { t } = useTranslation("contest");
  const personal = contest.startedAt || contest.deadlineAt;
  const endLabel = contest.individualDurationMinutes
    ? personal ? "individual.autoSubmit" : "individual.lastStart"
    : "endTime";
  const times = [
    ["startTime", (contest.individualDurationMinutes && contest.startedAt) || contest.startTime],
    [endLabel, candidateEnd(contest)],
  ].filter(([, value]) => value);
  return (
    <div className={styles.info}>
      <dl className={styles.times}>
        {times.map(([key, value]) => (
          <div key={key}>
            <dt>{t(key)}</dt>
            <dd>
              <time dateTime={value}>{new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short", hour12: false })}</time>
            </dd>
          </div>
        ))}
      </dl>
      {contest.rules && (
        <section className={styles.rules}>
          <h3>{t("workspace.overview.rules")}</h3>
          <MarkdownRenderer enableMath>{contest.rules}</MarkdownRenderer>
        </section>
      )}
      {onStartTour && (
        <button type="button" className={styles.tour} onClick={onStartTour}>
          <span>{t("studentWorkspace.replay", "重看操作導覽")}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
