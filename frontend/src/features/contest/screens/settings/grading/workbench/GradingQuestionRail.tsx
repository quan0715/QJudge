import { useTranslation } from "react-i18next";
import { ErrorFilled, WarningAltFilled } from "@carbon/icons-react";
import { APPEAL_STATUS } from "@/features/contest/constants/statusTones";
import { AppShellSecondary } from "@/shared/ui/kit";
import styles from "./GradingQuestionRail.module.scss";

export interface GradingRailUnit {
  id: string;
  number: string;
  title: string;
  graded: number;
  total: number;
  aiStatus?: "running" | "queued" | "failed";
  /** Open appeals on this question that wait for a teacher reply. */
  appealsAwaiting?: number;
}

interface GradingQuestionRailProps {
  /** Names the list as the sidebar's second level. */
  title: string;
  units: GradingRailUnit[];
  activeId: string;
  disabled: boolean;
  onSelect(unitId: string): void;
}

/** The questions to grade, as the sidebar's second level: number, title and how many answers are graded. */
export function GradingQuestionRail({ title, units, activeId, disabled, onSelect }: GradingQuestionRailProps) {
  const { t } = useTranslation("contest");
  const aiText = {
    running: t("workbench.aiRunning", "AI 批改中"),
    queued: t("workbench.aiQueued", "AI 排隊中"),
    failed: t("workbench.aiFailed", "AI 失敗"),
  };
  return (
    <AppShellSecondary>
      <aside className={styles.rail} data-level="secondary" aria-label={title}>
        <h2 className={styles.title}>{title}</h2>
        <nav className={styles.list} aria-label={t("workbench.questions", "題目")}>
          {units.map((unit) => {
            const done = unit.total > 0 && unit.graded >= unit.total;
            const working = unit.aiStatus === "running" || unit.aiStatus === "queued";
            const appeals = unit.appealsAwaiting ?? 0;
            const name = [
              `${unit.number}. ${unit.title}`,
              `${unit.graded} / ${unit.total}`,
              unit.aiStatus ? aiText[unit.aiStatus] : "",
              appeals > 0 ? t("workbench.status.appealsAwaitingCount", "待回覆申訴 {{count}}", { count: appeals }) : "",
            ].filter(Boolean).join("，");
            return (
              <button
                key={unit.id}
                type="button"
                className={styles.row}
                aria-current={unit.id === activeId ? "page" : undefined}
                aria-label={name}
                title={name}
                disabled={disabled}
                data-state={done ? "done" : "todo"}
                data-ai={unit.aiStatus}
                data-appeal={appeals > 0 || undefined}
                onClick={() => onSelect(unit.id)}
              >
                <span className={styles.number}>{unit.number}</span>
                <span className={styles.rowTitle}>{unit.title}</span>
                {unit.aiStatus === "failed" ? (
                  <span className={styles.mark} data-status-tone="danger"><ErrorFilled size={14} aria-hidden /></span>
                ) : appeals > 0 ? (
                  <span className={styles.mark} data-status-tone={APPEAL_STATUS.awaitingStaff.tone}><WarningAltFilled size={14} aria-hidden /></span>
                ) : null}
                <span
                  className={styles.count}
                  data-status-tone={working ? "accent" : done ? "success" : undefined}
                >
                  {unit.graded}/{unit.total}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>
    </AppShellSecondary>
  );
}
