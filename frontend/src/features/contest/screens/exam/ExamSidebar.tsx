import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ChartColumn, Checkmark, Dashboard, Download, Education, ListChecked, Screen, WarningAlt, TaskApproved, TaskEdit, View, type CarbonIconType } from "@carbon/icons-react";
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

/** Each phase's icon on the collapsed rail, drawn in the same line style as the tools below. */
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
 * the exam's tools, and the signed-in teacher. Collapsed, each phase keeps its own icon.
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

  // A phase's overview, then its own views: proctoring watches live and reads the exam's events; grading works the list.
  type SubView = { key: string; label: string; query: string; icon: CarbonIconType };
  const phaseViews: Partial<Record<EntryKey, SubView[]>> = {
    proctor: [
      { key: "live", label: t("examWorkspace.sidebar.liveProctor"), query: "?mode=live", icon: Screen },
      { key: "events", label: t("examWorkspace.sidebar.events"), query: "?view=events", icon: WarningAlt },
    ],
    ...(isPaper ? { grade: [{ key: "work", label: t("examWorkspace.sidebar.gradeList"), query: "?mode=work", icon: ListChecked }] } : {}),
  };
  const viewsOf = (key: EntryKey) => {
    const own = phaseViews[key];
    if (!own) return [];
    const overviewPath = examStepPath(classroomId, contest.id, entryStep(key, contest.status));
    return [
      { key: "overview", label: t("examWorkspace.sidebar.overview"), href: overviewPath, icon: Dashboard, active: view === "overview" },
      ...own.map((item) => ({ key: item.key, label: item.label, href: overviewPath + item.query, icon: item.icon, active: view === item.key })),
    ];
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
          const target = key === selected ? step : entryStep(key, contest.status);
          const name = t("examWorkspace.overview.entry." + key);
          const state = index < naturalIndex ? "done" : index === naturalIndex ? "now" : "upcoming";
          return (
            <li key={key} className={styles.phase} data-state={state}>
              <Link to={examStepPath(classroomId, contest.id, target)} className={styles.row}
                aria-current={key === selected ? "step" : undefined}
                aria-label={collapsed || !meta[key] ? name : `${name}，${meta[key]}`} title={collapsed ? name : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  if (key === selected && view !== "overview") goTo(examStepPath(classroomId, contest.id, target));
                  else requestStep(target);
                }}>
                {collapsed ? (
                  <PhaseIcon entry={key} />
                ) : (
                  <span className={styles.marker} aria-hidden="true">
                    {state === "done" ? <Checkmark size={12} /> : index + 1}
                  </span>
                )}
                {!collapsed && <span className={styles.label}>{name}</span>}
                {!collapsed && meta[key] && <span className={styles.meta} aria-hidden="true">{meta[key]}</span>}
              </Link>
              {key === selected && viewsOf(key).length > 0 && (
                <ul className={styles.views}>
                  {viewsOf(key).map(({ key: view, label, href, icon: Icon, active }) => (
                    <li key={view}>
                      <Link to={href} className={styles.view} aria-current={active ? "page" : undefined}
                        aria-label={label} title={collapsed ? label : undefined}
                        onClick={(event) => { event.preventDefault(); if (!active) goTo(href); }}>
                        {collapsed ? <Icon size={16} aria-hidden="true" /> : <span className={styles.label}>{label}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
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
  return <Icon size={20} aria-hidden="true" />;
}
