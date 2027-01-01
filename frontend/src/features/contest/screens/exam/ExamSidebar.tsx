import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight, Screen, Search } from "@popcornt/ui";
import { ArrowLeft, Download, Education } from "@/shared/ui/kit/TeacherIcons";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { useAppShellSidebar } from "@/shared/ui/kit";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { useExamGradingProgressQuery } from "../../hooks/useExamGradingProgress";
import { useContestAdmin } from "../../contexts";
import { ExamClock } from "./clock/ExamClock";
import {
  buildPhaseViews,
  buildSidebarQuickAction,
  buildUrgentSignals,
  PHASE_ICONS,
} from "./examSidebarModel";
import { currentEntry, ENTRIES, entryStep, stepEntry, type EntryKey } from "./steps/overview/overviewModel";
import styles from "./ExamSidebar.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  step: ExamStep;
  /** Grade appeals waiting for a teacher's reply. */
  appeals: number;
  now: number;
  previewPath: string;
  onRehearse: () => void;
  project?: () => void;
  requestStep: (step: ExamStep) => void;
  /** The phase's open sub-page: its overview, or one of its own views (live, events, work). */
  view: string;
  goTo: (path: string) => void;
  onExport: () => void;
  onSearch: () => void;
};

const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

/**
 * Exam Dossier Cover + Editorial Hairline Index: back-to-classroom link, exam type glyph,
 * 26px light title, time remaining, context-aware flush CTA, three lifecycle phases, hairline tools, and account.
 */
export function ExamSidebar({ classroomId, contest, step, appeals, now, previewPath, onRehearse, project, requestStep, view, goTo, onExport, onSearch }: Props) {
  const { t } = useTranslation("contest");
  const { collapsed } = useAppShellSidebar();
  const { participants } = useContestAdmin();

  const endMs = Date.parse(contest.endTime);
  const ended = now >= endMs;
  const isPaper = contest.contestType === "paper_exam";
  const gradable = isPaper && contest.status === "published" && ended;
  const grading = useExamGradingProgressQuery(contest.id, gradable).data ?? null;
  const selected = stepEntry(step);
  const natural = currentEntry({ status: contest.status, endMs }, now);
  const naturalIndex = ENTRIES.indexOf(natural);

  const signals = buildUrgentSignals({ contest, participants, grading, appeals, now, t });
  const quickAction = buildSidebarQuickAction({
    classroomId,
    contest,
    grading,
    appeals,
    now,
    selected,
    view,
    requestStep,
    goTo,
    onExport,
    t,
  });
  const viewsOf = buildPhaseViews({ classroomId, contest, now, selected, view, t });

  const classroomPath = classroomId ? `/classrooms/${classroomId}` : "/classrooms";
  // The exam's own name heads the sidebar, so the way back just says where it goes.
  const backLabel = t("examWorkspace.sidebar.backToClassroom", "返回教室");
  const exportLabel = t("adminLayout.header.exportFiles", "匯出檔案");
  const searchLabel = t("examWorkspace.spotlight.open");
  const mockLabel = t("rehearsal.title", "體驗考試流程");
  const QuickIcon = quickAction.icon;

  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined}>
      {collapsed ? (
        <div className={styles.collapsedHead}>
          <Link to={classroomPath} className={styles.backIconLink} aria-label={backLabel} title={backLabel}>
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <ExamClock contest={contest} variant="rail" />
        </div>
      ) : (
        <div className={styles.cover}>
          <Link to={classroomPath} className={styles.backLink} aria-label={backLabel} title={backLabel}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
          <div className={styles.titleBlock}>
            <h2 className={styles.title}>{contest.name}</h2>
          </div>
          <ExamClock contest={contest} variant="line" />
          <button
            type="button"
            className={styles.quickAction}
            data-testid="exam-sidebar-quick-action"
            onClick={quickAction.onClick}
          >
            <span>{quickAction.label}</span>
            <QuickIcon size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      <ol className={styles.phases}>
        {ENTRIES.map((key, index) => {
          // The row is the phase's overview, whichever of its views is open.
          const target = entryStep(key, contest.status);
          const name = t("examWorkspace.overview.entry." + key);
          const state = index < naturalIndex ? "done" : index === naturalIndex ? "now" : "upcoming";
          const views = viewsOf(key);
          const open = key === selected && views.length > 0;
          const signal = signals[key];
          const isCurrentOverview = key === selected && view === "overview";
          // The open page's place in the group: the phase row (its overview) first, then its views.
          const capsuleIndex = view === "overview" ? 0 : views.findIndex((item) => item.active) + 1;
          return (
            <li
              key={key}
              className={styles.phase}
              data-state={state}
              data-open={open || undefined}
              style={open ? ({ "--capsule-index": capsuleIndex } as CSSProperties) : undefined}
            >
              {collapsed && open && <span className={styles.capsule} aria-hidden="true" />}
              <Link
                to={examStepPath(classroomId, contest.id, target)}
                className={styles.row}
                // The phase row is its overview: the page while there, the step while one of its views is open.
                aria-current={key === selected ? (view === "overview" ? "page" : "step") : undefined}
                aria-label={collapsed || !signal ? name : `${name}，${signal.text}`}
                title={collapsed ? name : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  if (key === selected && view !== "overview") goTo(examStepPath(classroomId, contest.id, target));
                  else requestStep(target);
                }}
              >
                <span className={styles.marker} aria-hidden="true" data-status-tone={state === "now" ? "accent" : undefined}>
                  <PhaseIcon entry={key} />
                </span>
                {!collapsed && <span className={styles.label}>{name}</span>}
                {!collapsed && signal && (
                  <span className={styles.signal} data-tone={signal.tone} aria-hidden="true">
                    {signal.text}
                  </span>
                )}
                {!collapsed && !signal && !isCurrentOverview && (
                  <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
                )}
              </Link>
              {/* Every phase's views stay mounted, folded, so switching phases slides one group shut and the next open. */}
              {views.length > 0 && (
                <div className={styles.viewsFold} inert={!open} aria-hidden={!open || undefined}>
                  <ul className={styles.views}>
                    {views.map(({ key: subKey, label, href, icon: Icon, active }) => (
                      <li key={subKey}>
                        <Link
                          to={href}
                          className={styles.view}
                          aria-current={active ? "page" : undefined}
                          aria-label={label}
                          title={collapsed ? label : undefined}
                          onClick={(event) => {
                            event.preventDefault();
                            if (!active) goTo(href);
                          }}
                        >
                          {collapsed ? (
                            <Icon size={16} aria-hidden="true" />
                          ) : (
                            <>
                              <span className={styles.label}>{label}</span>
                              {!active && <ArrowUpRight size={13} className={styles.hoverArrow} aria-hidden="true" />}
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

      <div className={styles.tools}>
        <button
          type="button"
          className={styles.toolRow}
          onClick={onSearch}
          aria-label={searchLabel}
          aria-keyshortcuts="Meta+K Control+K"
          title={collapsed ? searchLabel : undefined}
        >
          <Search size={16} aria-hidden="true" />
          {!collapsed && (
            <>
              <span className={styles.toolLabel}>{searchLabel}</span>
              <kbd className={styles.shortcut} aria-hidden="true">{SHORTCUT}</kbd>
            </>
          )}
        </button>
        <button
          type="button"
          className={styles.toolRow}
          onClick={onExport}
          aria-label={exportLabel}
          title={collapsed ? exportLabel : undefined}
        >
          <Download size={16} aria-hidden="true" />
          {!collapsed && (
            <>
              <span className={styles.toolLabel}>{exportLabel}</span>
              <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
            </>
          )}
        </button>
        {project && (
          <button type="button" className={styles.toolRow} onClick={project}
            aria-label={t("projection.open")} title={collapsed ? t("projection.open") : undefined}>
            <Screen size={16} aria-hidden="true" />
            {!collapsed && <>
              <span className={styles.toolLabel}>{t("projection.open")}</span>
              <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
            </>}
          </button>
        )}
        <a
          href={previewPath}
          onClick={(event) => { event.preventDefault(); onRehearse(); }}
          className={styles.toolRow}
          target="_blank"
          rel="noopener"
          aria-label={mockLabel}
          title={collapsed ? mockLabel : undefined}
        >
          <Education size={16} aria-hidden="true" />
          {!collapsed && (
            <>
              <span className={styles.toolLabel}>{mockLabel}</span>
              <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
            </>
          )}
        </a>
        <AgentWorkspaceLink classroomId={classroomId} examId={contest.id} goTo={goTo} row={{
          className: styles.toolRow,
          compact: collapsed,
          trailing: <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />,
        }} />
        <AiAssistantNavButton
          row={{
            className: styles.toolRow,
            compact: collapsed,
            trailing: collapsed ? undefined : <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />,
          }}
        />
      </div>

      <SidebarAccount compact={collapsed} className={collapsed ? styles.iconSwitch : styles.account} />
    </div>
  );
}

function PhaseIcon({ entry }: { entry: EntryKey }) {
  const Icon = PHASE_ICONS[entry];
  return <Icon size={16} aria-hidden="true" />;
}
