import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StatusIndicator } from "@/shared/ui/kit";
import { CONTEST_STATUS } from "@/features/contest/constants/statusTones";
import type { ExamStep } from "../../domain/examLifecycle";
import { stepEntry } from "./steps/overview/overviewModel";
import styles from "./ExamStepHeader.module.scss";

type Props = {
  contest: ContestDetail;
  step: ExamStep;
  actions: ReactNode;
  /** Names a view inside the phase, such as live proctoring, in place of the phase name. */
  title?: string;
};

/** The top of the card: the phase or the open view as a big title, the exam's status beside it, and the page's own buttons. */
export function ExamStepHeader({ contest, step, actions, title }: Props) {
  const { t } = useTranslation("contest");
  const statusDot = (
    <span className={styles.statusIndicator}>
      <StatusIndicator {...CONTEST_STATUS[contest.status]}>
        {t(contest.status === "draft" ? "examWorkspace.publish.draft" : "examWorkspace.publish.published")}
      </StatusIndicator>
    </span>
  );

  return (
    <header className={styles.header}>
      <div className={styles.lead}>
        <div className={styles.heading}>
          <h1 className={styles.title}>
            {title ?? (step === "compose" ? t("examWorkspace.sidebar.compose") : t("examWorkspace.overview.entry." + stepEntry(step)))}
          </h1>
          {statusDot}
        </div>
        <div className={styles.actions}>{actions}</div>
      </div>
    </header>
  );
}
