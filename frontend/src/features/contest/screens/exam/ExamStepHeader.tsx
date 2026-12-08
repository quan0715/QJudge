import type { ReactNode } from "react";
import { ArrowLeft } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StatusIndicator } from "@/shared/ui/kit";
import { CONTEST_STATUS } from "@/features/contest/constants/statusTones";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { stepEntry } from "./steps/overview/overviewModel";
import styles from "./ExamStepHeader.module.scss";

export type ExamStepDrill = {
  backTo: string;
  backLabel: string;
  contextLabel: string;
  onBack: () => void;
};

type Props = {
  classroomId: string;
  contest: ContestDetail;
  step: ExamStep;
  requestStep: (step: ExamStep) => void;
  actions: ReactNode;
  drill?: ExamStepDrill;
  /** Names a view inside the phase, such as live proctoring, in place of the phase name. */
  title?: string;
};

/** The top of the card: the phase as a big title, the exam's status under it, and the phase's own buttons. Workbenches get a back link instead. */
export function ExamStepHeader({ classroomId, contest, step, requestStep, actions, drill, title }: Props) {
  const { t } = useTranslation("contest");
  const statusDot = (
    <span className={styles.statusIndicator}>
      <StatusIndicator {...CONTEST_STATUS[contest.status]}>
        {t(contest.status === "draft" ? "examWorkspace.publish.draft" : "examWorkspace.publish.published")}
      </StatusIndicator>
    </span>
  );

  const activeDrill: ExamStepDrill | undefined =
    drill ??
    (step === "compose"
      ? {
          backTo: examStepPath(classroomId, contest.id, "publish"),
          backLabel: t("examWorkspace.prepare.backToPrepare", "返回準備頁"),
          contextLabel: t("examWorkspace.prepare.questionsTileTitle", "試卷與出題工作台"),
          onBack: () => requestStep("publish"),
        }
      : undefined);

  if (activeDrill) {
    return (
      <header className={styles.header} data-mode="drill">
        <div className={styles.lead}>
          <Link
            to={activeDrill.backTo}
            className={styles.backLink}
            onClick={(event) => {
              event.preventDefault();
              activeDrill.onBack();
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{activeDrill.backLabel}</span>
          </Link>
          <span className={styles.backDivider} aria-hidden="true" />
          <h1 className={styles.drillTitle}>{activeDrill.contextLabel}</h1>
          <div className={styles.actions}>{actions}</div>
        </div>
      </header>
    );
  }

  return (
    <header className={styles.header}>
      <div className={styles.lead}>
        <div className={styles.heading}>
          <h1 className={styles.title}>{title ?? t("examWorkspace.overview.entry." + stepEntry(step))}</h1>
          {statusDot}
        </div>
        <div className={styles.actions}>{actions}</div>
      </div>
    </header>
  );
}
