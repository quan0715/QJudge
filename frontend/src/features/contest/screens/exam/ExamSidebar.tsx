import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ChartColumn, DataTable, Download, Edit, Education, ListChecked, Screen, WarningAlt, TaskApproved, TaskEdit, View, type CarbonIconType } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { useAppShellSidebar } from "@/shared/ui/kit";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { useExamGradingProgressQuery } from "../../hooks/useExamGradingProgress";
import { useContestAdmin } from "../../contexts";
import { ExamClock } from "./clock/ExamClock";
import { countAttempts, currentEntry, ENTRIES, entryStep, stepEntry, type EntryKey } from "./steps/overview/overviewModel";
import styles from "./ExamSidebar.module.scss";

/**
 * Each phase's icon, open or collapsed, so a phase keeps its place and shape across the toggle.
 * Every sidebar icon is 16px like the tools: Carbon's 2-unit strokes land on whole pixels at 16,
 * while 20 scales them to blurry 1.25px lines.
 */
const PHASE_ICONS: Record<EntryKey, CarbonIconType> = {
  prepare: TaskEdit,
  proctor: View,
  grade: TaskApproved,
  results: ChartColumn,
};

type Props = {
  classroomId: string;
  contest: ContestDetail;
  step: ExamStep;
  /** Grade appeals waiting for a teacher's reply. */
  appeals: number;
  now: number;
  previewPath: string;
  requestStep: (step: ExamStep) => void;
  /** The phase's open sub-page: its overview, or one of its own views (live, events, work). */
  view: string;
  goTo: (path: string) => void;
  onExport: () => void;
};

/**
 * Every way around the exam, top to bottom: the exam's name and state, its four phases,
 * the exam's tools, and the signed-in teacher. Each phase is its icon; the one the exam is in has a dot.
 */
export function ExamSidebar({ classroomId, contest, step, appeals, now, previewPath, requestStep, view, goTo, onExport }: Props) {
  const { t } = useTranslation("contest");
  const { collapsed } = useAppShellSidebar();
  const { participants } = useContestAdmin();
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);
  const started = now >= startMs;
  const ended = now >= endMs;
  const isPaper = contest.contestType === "paper_exam";
  const gradable = isPaper && contest.status === "published" && ended;
  const grading = useExamGradingProgressQuery(contest.id, gradable).data ?? null;
  const selected = stepEntry(step);
  const natural = currentEntry({
    status: contest.status, startMs, endMs, resultsPublished: Boolean(contest.resultsPublished),
    autoGraded: !isPaper, grading,
  }, now);
  const naturalIndex = ENTRIES.indexOf(natural);


  const attempts = countAttempts(participants);
  const questionCount = isPaper ? contest.examQuestionsCount ?? 0 : contest.problems?.length ?? 0;
  const meta: Record<EntryKey, string> = {
    prepare: t("examWorkspace.overview.questionCount", { count: questionCount }),
    proctor: !started ? t("examWorkspace.overview.participantCount", { count: participants.length })
      : !ended ? t("examWorkspace.overview.answering", { count: attempts.active })
      : `${attempts.submitted} / ${participants.length}`,
    grade: appeals ? t("examWorkspace.overview.appealCount", { count: appeals })
      : !isPaper ? (ended ? t("examWorkspace.sidebar.autoGraded") : "")
      : grading?.pending ? t("examWorkspace.overview.pendingGrading", { count: grading.pending }) : "",
    results: contest.resultsPublished ? t("examWorkspace.overview.resultsPublished") : "",
  };

  // A phase's own views beside its overview, which is the phase row itself: preparation edits the questions,
  // proctoring watches live and reads the exam's events, grading works the list, results lay every score out in one
  // table. A view is the overview with a query, or a step of its own.
  type SubView = { key: string; label: string; query?: string; step?: ExamStep; icon: CarbonIconType };
  const phaseViews: Partial<Record<EntryKey, SubView[]>> = {
    prepare: [{ key: "compose", label: t("examWorkspace.sidebar.compose"), step: "compose", icon: Edit }],
    proctor: [
      { key: "live", label: t("examWorkspace.sidebar.liveProctor"), query: "?mode=live", icon: Screen },
      { key: "events", label: t("examWorkspace.sidebar.events"), query: "?view=events", icon: WarningAlt },
    ],
    ...(isPaper ? { grade: [{ key: "work", label: t("examWorkspace.sidebar.gradeList"), query: "?mode=work", icon: ListChecked }] } : {}),
    results: [{ key: "table", label: t("examWorkspace.sidebar.resultsTable"), query: "?mode=table", icon: DataTable }],
  };
  const viewsOf = (key: EntryKey) => {
    const own = phaseViews[key];
    if (!own) return [];
    const overviewPath = examStepPath(classroomId, contest.id, entryStep(key, contest.status));
    return own.map((item) => ({
      key: item.key, label: item.label, icon: item.icon, active: key === selected && view === item.key,
      href: item.step ? examStepPath(classroomId, contest.id, item.step) : overviewPath + (item.query ?? ""),
    }));
  };

  const exportLabel = t("adminLayout.header.exportFiles", "匯出檔案");
  const mockLabel = t("examWorkspace.sidebar.mockExam");

  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined}>
      {collapsed ? (
        <ExamClock contest={contest} variant="rail" />
      ) : (
        <div className={styles.context}>
          <h2 className={styles.title}>{contest.name}</h2>
          <ExamClock contest={contest} variant="line" />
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
          // The open page's place in the group: the phase row (its overview) first, then its views.
          const capsuleIndex = view === "overview" ? 0 : views.findIndex((item) => item.active) + 1;
          return (
            <li key={key} className={styles.phase} data-state={state} data-open={open || undefined}
              style={open ? ({ "--capsule-index": capsuleIndex } as CSSProperties) : undefined}>
              {collapsed && open && <span className={styles.capsule} aria-hidden="true" />}
              <Link to={examStepPath(classroomId, contest.id, target)} className={styles.row}
                // The phase row is its overview: the page while there, the step while one of its views is open.
                aria-current={key === selected ? (view === "overview" ? "page" : "step") : undefined}
                aria-label={collapsed || !meta[key] ? name : `${name}，${meta[key]}`} title={collapsed ? name : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  if (key === selected && view !== "overview") goTo(examStepPath(classroomId, contest.id, target));
                  else requestStep(target);
                }}>
                <span className={styles.marker} aria-hidden="true" data-status-tone={state === "now" ? "accent" : undefined}>
                  <PhaseIcon entry={key} />
                </span>
                {!collapsed && <span className={styles.label}>{name}</span>}
                {!collapsed && meta[key] && <span className={styles.meta} aria-hidden="true">{meta[key]}</span>}
              </Link>
              {/* Every phase's views stay mounted, folded, so switching phases slides one group shut and the next open. */}
              {views.length > 0 && (
                <div className={styles.viewsFold} inert={!open} aria-hidden={!open || undefined}>
                <ul className={styles.views}>
                  {views.map(({ key: view, label, href, icon: Icon, active }) => (
                    <li key={view}>
                      <Link to={href} className={styles.view} aria-current={active ? "page" : undefined}
                        aria-label={label} title={collapsed ? label : undefined}
                        onClick={(event) => { event.preventDefault(); if (!active) goTo(href); }}>
                        {collapsed ? <Icon size={16} aria-hidden="true" /> : <span className={styles.label}>{label}</span>}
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
        <button type="button" className={styles.row} onClick={onExport}
          aria-label={exportLabel} title={collapsed ? exportLabel : undefined}>
          <Download size={16} aria-hidden="true" />
          {!collapsed && <span className={styles.label}>{exportLabel}</span>}
        </button>
        <a href={previewPath} className={styles.row} target="_blank" rel="noopener"
          aria-label={mockLabel} title={collapsed ? mockLabel : undefined}>
          <Education size={16} aria-hidden="true" />
          {!collapsed && <span className={styles.label}>{mockLabel}</span>}
        </a>
        <AiAssistantNavButton row={{ className: styles.row, compact: collapsed }} />
      </div>

      <SidebarAccount compact={collapsed} className={collapsed ? styles.iconSwitch : styles.account} />
    </div>
  );
}

function PhaseIcon({ entry }: { entry: EntryKey }) {
  const Icon = PHASE_ICONS[entry];
  return <Icon size={16} aria-hidden="true" />;
}
