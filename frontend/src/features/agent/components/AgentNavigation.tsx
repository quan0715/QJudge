import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Chat, Grid, IconButton, ListChecks, Notebook, Sidebar } from "@popcornt/ui";
import styles from "../screens/AgentScreen.module.scss";

export interface AgentNavigation {
  classrooms(): void;
  conversation(): void;
  activity(): void;
  paper(): void;
  account?: ReactNode;
}

export function AgentRail({ actions, current }: {
  actions: AgentNavigation;
  current: "conversation" | "activity" | "paper";
}) {
  const { t } = useTranslation("agent");
  const destinations = [
    { name: "conversation", label: t("chatWorkspace"), Icon: Chat },
    { name: "activity", label: t("tasks.tasks"), Icon: ListChecks },
    { name: "paper", label: t("bench.papers"), Icon: Notebook },
  ] as const;
  return (
    <Sidebar label={t("workspaceLink")} className={styles.rail}>
      <IconButton label={t("backToClassrooms")} tooltipSide="right" size="lg" onClick={actions.classrooms}>
        <Grid size={20} aria-hidden />
      </IconButton>
      <span className={styles.divider} />
      {destinations.map(({ name, label, Icon }) => (
        <IconButton key={name} label={label} size="lg" tooltipSide="right"
          aria-current={name === current ? "page" : undefined} onClick={actions[name]}>
          <Icon size={20} aria-hidden />
        </IconButton>
      ))}
      <div className={styles.account}>{actions.account}</div>
    </Sidebar>
  );
}
