import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Checkmark, ChevronRight } from "@/shared/ui/kit";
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
  const listId = useId();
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
        // Only the current phase belongs on the rail, regardless of a preview in the wide sidebar.
        const views = collapsed && !current ? [] : viewsOf(key);
        const open = views.length > 0 && (collapsed || expanded === key);
        const groupId = listId + "-" + key;
        return (
          <li key={key} className={styles.phase} data-open={open || undefined}>
            <div className={styles.line}>
              <Link
                to={path}
                className={styles.row}
                aria-current={current ? (view === "overview" ? "page" : "step") : undefined}
                aria-label={collapsed || !signal ? name : name + "，" + signal.text}
                title={collapsed ? name : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  closeDrawer?.();
                  if (current && view !== "overview") goTo(path);
                  else {
                    if (current) setExpanded(key);
                    requestStep(target);
                  }
                }}
              >
                <span className={styles.marker} aria-hidden="true" data-status-tone={natural === key ? "accent" : undefined}>
                  <Icon size={collapsed ? 20 : 16} />
                </span>
                {!collapsed && <span className={styles.label}>{name}</span>}
                {!collapsed && signal && (
                  <span className={styles.signal} data-tone={signal.tone} aria-hidden="true">{signal.text}</span>
                )}
              </Link>
              {!collapsed && views.length > 0 && (
                <button
                  type="button"
                  className={styles.toggle}
                  aria-expanded={open}
                  aria-controls={groupId}
                  aria-label={t(open ? "examWorkspace.sidebar.collapseGroup" : "examWorkspace.sidebar.expandGroup", { name })}
                  onClick={() => setExpanded(open ? null : key)}
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            {views.length > 0 && (
              <div id={groupId} className={styles.viewsFold} inert={!open} aria-hidden={!open || undefined}>
                <ul className={styles.views}>
                  {views.map(({ key: subKey, label, href, icon: SubIcon, active }) => (
                    <li key={subKey}>
                      <Link
                        to={href}
                        className={styles.view}
                        aria-current={active ? "page" : undefined}
                        aria-label={label}
                        title={collapsed ? label : undefined}
                        onClick={(event) => {
                          event.preventDefault();
                          if (active && onActiveView) return onActiveView();
                          closeDrawer?.();
                          if (!active) goTo(href);
                        }}
                      >
                        {collapsed ? <SubIcon size={16} aria-hidden="true" /> : (
                          <>
                            <span className={styles.label}>{label}</span>
                            {active && <Checkmark size={16} aria-hidden="true" />}
                          </>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
