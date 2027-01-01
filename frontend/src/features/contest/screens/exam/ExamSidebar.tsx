import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight, Screen, Search } from "@popcornt/ui";
import { ArrowLeft, Download, Education } from "@/shared/ui/kit/TeacherIcons";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { useAppShellSidebar } from "@/shared/ui/kit";
import type { ExamStep } from "../../domain/examLifecycle";
import { useExamGradingProgressQuery } from "../../hooks/useExamGradingProgress";
import { useContestAdmin } from "../../contexts";
import { ExamClock } from "./clock/ExamClock";
import {
  buildSidebarQuickAction,
  buildUrgentSignals,
} from "./examSidebarModel";
import { ExamPhaseList } from "./ExamPhaseList";
import { stepEntry } from "./steps/overview/overviewModel";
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

export function ExamSidebarHeader({
  classroomId, contest, classroomName, closeDrawer,
}: Pick<Props, "classroomId" | "contest"> & { classroomName?: string; closeDrawer?: () => void }) {
  const { t } = useTranslation("contest");
  const label = classroomName ?? t("examWorkspace.sidebar.backToClassroom", "返回教室");
  return (
    <div className={styles.context} data-drawer={Boolean(closeDrawer) || undefined}>
      <Link to={classroomId ? "/classrooms/" + classroomId : "/classrooms"} className={styles.backLink}
        title={label} onClick={closeDrawer}>
        <ArrowLeft size={14} aria-hidden="true" />
        <span>{label}</span>
      </Link>
      <ExamClock contest={contest} variant="line" />
    </div>
  );
}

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

  const classroomPath = classroomId ? `/classrooms/${classroomId}` : "/classrooms";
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
          <h2 className={styles.title}>{contest.name}</h2>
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

      <ExamPhaseList
        classroomId={classroomId}
        contest={contest}
        now={now}
        selected={selected}
        view={view}
        signals={signals}
        collapsed={collapsed}
        requestStep={requestStep}
        goTo={goTo}
      />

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
