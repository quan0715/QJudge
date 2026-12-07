import { useTranslation } from "react-i18next";
import { ErrorFilled, WarningAltFilled } from "@carbon/icons-react";
import { APPEAL_STATUS } from "@/features/contest/constants/statusTones";
import styles from "./GradingWorkbench.module.scss";

export interface StripUnit {
  id: string;
  number: string;
  title: string;
  graded: number;
  total: number;
  aiStatus?: "running" | "queued" | "failed";
  /** Open appeals on this question that wait for a teacher reply. */
  appealsAwaiting?: number;
}

interface WorkbenchQuestionStripProps {
  units: StripUnit[];
  activeId: string;
  disabled: boolean;
  onSelect(unitId: string): void;
}

/** A narrow column of question numbers, like the answer sheet students see: one click to any question, its state at a glance. */
export function WorkbenchQuestionStrip({ units, activeId, disabled, onSelect }: WorkbenchQuestionStripProps) {
  const { t } = useTranslation("contest");
  return (
    <nav className={styles.questionStrip} aria-label={t("workbench.questions", "題目")}>
      {units.map((unit) => {
        const done = unit.total > 0 && unit.graded >= unit.total;
        const working = unit.aiStatus === "running" || unit.aiStatus === "queued";
        const appeals = unit.appealsAwaiting ?? 0;
        const name = [
          `${unit.number}. ${unit.title}`,
          `${unit.graded} / ${unit.total}`,
          appeals > 0 ? t("workbench.status.appealsAwaitingCount", "待回覆申訴 {{count}}", { count: appeals }) : "",
        ].filter(Boolean).join("，");
        return (
          <button
            key={unit.id}
            type="button"
            className={styles.stripCell}
            aria-current={unit.id === activeId ? "page" : undefined}
            aria-label={name}
            title={name}
            disabled={disabled}
            data-state={done ? "done" : "todo"}
            data-status-tone={working ? "accent" : done ? "success" : undefined}
            data-ai={unit.aiStatus}
            data-appeal={appeals > 0 || undefined}
            onClick={() => onSelect(unit.id)}
          >
            {unit.number}
            {unit.aiStatus === "failed" ? (
              <span className={styles.stripMark} data-status-tone="danger"><ErrorFilled size={12} aria-hidden /></span>
            ) : appeals > 0 ? (
              <span className={styles.stripMark} data-status-tone={APPEAL_STATUS.awaitingStaff.tone}><WarningAltFilled size={12} aria-hidden /></span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
