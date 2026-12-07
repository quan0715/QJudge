import type { MouseEvent, ReactNode } from "react";
import { ArrowLeft } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StatusIndicator, ToolbarSegment } from "@/shared/ui/kit";
import { CONTEST_STATUS } from "@/features/contest/constants/statusTones";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { EntryIllustration } from "./steps/overview/EntryIllustration";
import { ENTRIES, entryStep, stepEntry } from "./steps/overview/overviewModel";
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
  /** Grade appeals waiting for a teacher's reply. */
  appeals: number;
  requestStep: (step: ExamStep) => void;
  actions: ReactNode;
  drill?: ExamStepDrill;
};

/** Every step's header: the exam on the left, the overview's four entries as tabs on the right (except drill-in workbench modes). */
export function ExamStepHeader({ classroomId, contest, step, appeals, requestStep, actions, drill }: Props) {
  const { t } = useTranslation("contest");
  const current = stepEntry(step);
  const go = (target: ExamStep) => (event: MouseEvent) => {
    event.preventDefault();
    requestStep(target);
  };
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
        <h1 className={styles.title}>{contest.name}</h1>
        {statusDot}
        <div className={styles.actions}>{actions}</div>
      </div>
      <nav aria-label={t("examWorkspace.overview.entries")} className={styles.tabs}>
        {ENTRIES.map((key) => {
          const target = entryStep(key, contest.status);
          return (
            <ToolbarSegment key={key} to={examStepPath(classroomId, contest.id, target)} className={styles.tab} data-entry={key}
              selected={key === current} onClick={go(key === current ? step : target)}>
              <EntryIllustration entry={key} />
              <span>{t("examWorkspace.overview.entry." + key)}</span>
              {key === "grade" && appeals > 0 && <span className={styles.badge}>{t("examWorkspace.grade.appealsMeta", { count: appeals })}</span>}
            </ToolbarSegment>
          );
        })}
      </nav>
    </header>
  );
}
