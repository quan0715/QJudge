import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Checkmark, SidebarGroup, SidebarItem, type SidebarItemProps } from "@/shared/ui/kit";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { buildPhaseViews, PHASE_ICONS, type UrgentSignal } from "./examSidebarModel";
import { currentEntry, ENTRIES, entryStep, type EntryKey } from "./steps/overview/overviewModel";
import styles from "./ExamPhaseList.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  now: number;
  selected: EntryKey;
  view: string;
  signals: Partial<Record<EntryKey, UrgentSignal>>;
  collapsed?: boolean;
  requestStep: (step: ExamStep) => void;
  goTo: (path: string) => void;
  closeDrawer?: () => void;
  onActiveView?: () => void;
};

/** Disclosing another group is local. Only links invoke the workspace's save-before-leave handlers. */
export function ExamPhaseList(props: Props) {
  // Reset the disclosure only after navigation succeeds, including browser history changes.
  return <PhaseLinks key={[props.contest.id, props.selected, props.view, props.collapsed].join("/")} {...props} />;
}

function PhaseLinks({
  classroomId, contest, now, selected, view, signals, collapsed, requestStep, goTo, closeDrawer, onActiveView,
}: Props) {
  const { t } = useTranslation("contest");
  const [expanded, setExpanded] = useState<EntryKey | null>(selected);
  const natural = currentEntry({ status: contest.status, endMs: Date.parse(contest.endTime) }, now);
  const viewsOf = buildPhaseViews({ classroomId, contest, now, selected, view, t });

  return (
    <ol className={styles.phases} data-collapsed={collapsed || undefined} data-drawer={Boolean(closeDrawer) || undefined}>
      {ENTRIES.map((key) => {
        const target = entryStep(key, contest.status);
        const path = examStepPath(classroomId, contest.id, target);
        const name = t("examWorkspace.overview.entry." + key);
        const Icon = PHASE_ICONS[key];
        const signal = signals[key];
        const current = key === selected;
        const views = viewsOf(key);
        const open = expanded === key;
        const parent: SidebarItemProps = {
          to: path,
          label: name,
          current: current && (view === "overview" || "step"),
          icon: (
            <span className={styles.marker} data-status-tone={natural === key ? "accent" : undefined}>
              <Icon size={collapsed ? 20 : 16} />
            </span>
          ),
          trailing: signal && <span className={styles.signal} data-tone={signal.tone}>{signal.text}</span>,
          onClick(event) {
            // The workspace owns navigation and can cancel it if saving fails.
            event.preventDefault();
            if (current && view !== "overview") goTo(path);
            else {
              if (current) setExpanded(key);
              requestStep(target);
            }
          },
        };
        return (
          <li key={key}>
            {!views.length ? <SidebarItem {...parent} /> : (
              <SidebarGroup
                label={name}
                parent={parent}
                toggleLabel={t(open ? "examWorkspace.sidebar.collapseGroup" : "examWorkspace.sidebar.expandGroup", { name })}
                expanded={open}
                onExpandedChange={(next) => setExpanded(next ? key : null)}
              >
                {views.map(({ key: subKey, label, href, icon: SubIcon, active }) => (
                  <SidebarItem
                    key={subKey}
                    to={href}
                    label={label}
                    icon={<SubIcon size={16} />}
                    current={active}
                    trailing={active && !collapsed ? <Checkmark size={16} aria-hidden="true" /> : null}
                    onClick={(event) => {
                      event.preventDefault();
                      if (active) return (onActiveView ?? closeDrawer)?.();
                      goTo(href);
                    }}
                  />
                ))}
              </SidebarGroup>
            )}
          </li>
        );
      })}
    </ol>
  );
}
