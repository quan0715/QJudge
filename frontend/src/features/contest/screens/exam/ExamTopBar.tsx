import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight, Close, Search } from "@popcornt/ui";
import { ArrowLeft, Download, Education } from "@/shared/ui/kit/TeacherIcons";
import type { ContestDetail } from "@/core/entities/contest.entity";
import {
  TeacherBrand,
  TeacherWorkspaceActions,
} from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { getClassroom } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContext";
import {
  FlushToolbar,
  Tabs,
  ToolbarDivider,
  ToolbarSegment,
  ToolbarSpacer,
  useAppShellDrawer,
} from "@/shared/ui/kit";
import { getExamPreviewPath } from "../../domain/contestRoutePolicy";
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
import { ENTRIES, entryStep, stepEntry } from "./steps/overview/overviewModel";
import mobileStyles from "./ExamMobileNav.module.scss";
import styles from "./ExamWorkspaceScreen.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  step: ExamStep;
  view?: string;
  now?: number;
  appeals?: number;
  requestStep: (step: ExamStep) => void;
  goTo: (path: string) => void;
  onExport?: () => void;
  onSearch: () => void;
};

export function ExamMobileNav({
  classroomId,
  contest,
  step,
  view = "overview",
  now: nowProp,
  appeals = 0,
  requestStep,
  goTo,
  onExport,
  onSearch,
}: Props) {
  const { t } = useTranslation("contest");
  const { close, hasSecondary, setSecondaryHost } = useAppShellDrawer();
  const [level, setLevel] = useState<"steps" | "questions">("questions");
  const { participants } = useContestAdmin();
  const [fallbackNow] = useState(() => Date.now());
  const now = nowProp ?? fallbackNow;
  const { data: classroom } = useQuery({
    queryKey: ["teacher-classroom", classroomId],
    queryFn: async () => (await getClassroom(classroomId)) ?? null,
    enabled: Boolean(classroomId),
    staleTime: 30_000,
  });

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
    requestStep: (nextStep) => {
      close();
      requestStep(nextStep);
    },
    goTo: (path) => {
      close();
      goTo(path);
    },
    onExport: () => {
      close();
      onExport?.();
    },
    t,
  });
  const viewsOf = buildPhaseViews({ classroomId, contest, now, selected, view, t });

  const classroomPath = classroomId ? `/classrooms/${classroomId}` : "/classrooms";
  const backLabel = classroom?.name ?? t("examWorkspace.sidebar.backToClassroom", "返回教室");
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  const exportLabel = t("adminLayout.header.exportFiles", "匯出檔案");
  const mockLabel = t("rehearsal.title", "體驗考試流程");
  const QuickIcon = quickAction.icon;

  const showList = view === "compose" && hasSecondary;
  const navigation = (
    <>
      <div className={mobileStyles.cover}>
        <Link to={classroomPath} className={mobileStyles.backLink} onClick={close}>
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
        <div className={mobileStyles.titleBlock}>
          <div className={mobileStyles.examTitle}>{contest.name}</div>
        </div>
        <ExamClock contest={contest} variant="line" />
        <button type="button" className={mobileStyles.quickAction} onClick={quickAction.onClick}>
          <span>{quickAction.label}</span>
          <QuickIcon size={16} aria-hidden="true" />
        </button>
      </div>

      <ol className={mobileStyles.nav}>
        {ENTRIES.map((key) => {
          const target = entryStep(key, contest.status);
          const name = t("examWorkspace.overview.entry." + key);
          const Icon = PHASE_ICONS[key];
          const signal = signals[key];
          const views = viewsOf(key);
          const open = key === selected && views.length > 0;
          const isCurrentOverview = key === selected && view === "overview";
          return (
            <li key={key} className={mobileStyles.navItem}>
              <Link
                to={examStepPath(classroomId, contest.id, target)}
                className={mobileStyles.row}
                aria-current={key === selected ? (view === "overview" ? "page" : "step") : undefined}
                aria-label={signal ? `${name}，${signal.text}` : name}
                onClick={(event) => {
                  event.preventDefault();
                  close();
                  if (key === selected && view !== "overview") goTo(examStepPath(classroomId, contest.id, target));
                  else requestStep(target);
                }}
              >
                <Icon size={16} aria-hidden="true" />
                <span className={mobileStyles.label}>{name}</span>
                {signal ? (
                  <span className={mobileStyles.signal} data-tone={signal.tone} aria-hidden="true">
                    {signal.text}
                  </span>
                ) : (
                  !isCurrentOverview && <ArrowUpRight size={15} className={mobileStyles.goArrow} aria-hidden="true" />
                )}
              </Link>
              {open && (
                <ul className={mobileStyles.views}>
                  {views.map(({ key: subKey, label, href, active }) => (
                    <li key={subKey}>
                      <Link
                        to={href}
                        className={mobileStyles.view}
                        aria-current={active ? "page" : undefined}
                        onClick={(event) => {
                          event.preventDefault();
                          if (active && showList) {
                            setLevel("questions");
                            return;
                          }
                          close();
                          if (!active) goTo(href);
                        }}
                      >
                        <span className={mobileStyles.label}>{label}</span>
                        {!active && <ArrowUpRight size={13} className={mobileStyles.goArrow} aria-hidden="true" />}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      <div className={mobileStyles.tools}>
        <button
          type="button"
          className={mobileStyles.toolRow}
          onClick={() => {
            close();
            onSearch();
          }}
        >
          <Search size={16} aria-hidden="true" />
          <span className={mobileStyles.label}>{t("examWorkspace.spotlight.open")}</span>
        </button>
        {onExport && (
          <button
            type="button"
            className={mobileStyles.toolRow}
            onClick={() => {
              close();
              onExport();
            }}
          >
            <Download size={16} aria-hidden="true" />
            <span className={mobileStyles.label}>{exportLabel}</span>
            <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />
          </button>
        )}
        <a
          href={previewPath}
          className={mobileStyles.toolRow}
          target="_blank"
          rel="noopener"
          onClick={close}
        >
          <Education size={16} aria-hidden="true" />
          <span className={mobileStyles.label}>{mockLabel}</span>
          <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />
        </a>
        <AgentWorkspaceLink classroomId={classroomId} examId={contest.id} goTo={goTo} closeDrawer={close} row={{
          className: mobileStyles.toolRow,
          trailing: <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />,
        }} />
      </div>
    </>
  );

  return (
    <nav className={mobileStyles.drawerNav} aria-label={t("examWorkspace.navigation")}>
      <div className={mobileStyles.drawerHead}>
        <TeacherBrand />
        <button type="button" className={mobileStyles.closeBtn} aria-label="關閉選單" onClick={close}>
          <Close size={16} aria-hidden="true" />
        </button>
      </div>
      {showList ? (
        <div className={mobileStyles.levels}>
          <Tabs<"steps" | "questions">
            size="sm"
            label={t("examWorkspace.sidebar.compose")}
            tabs={[
              { key: "steps", label: t("examWorkspace.navigation") },
              { key: "questions", label: t("examEditor.questionList") },
            ]}
            current={level}
            onSelect={setLevel}
          >
            {level === "steps" && <div className={mobileStyles.steps}>{navigation}</div>}
            <div ref={setSecondaryHost} className={mobileStyles.questions} hidden={level !== "questions"} />
          </Tabs>
        </div>
      ) : navigation}
    </nav>
  );
}

/** The strip above the card: small tools only. Where the teacher is lives at the top of the sidebar. */
export function ExamTopBar({ contest, onExport }: Pick<Props, "contest" | "onExport">) {
  const { t } = useTranslation("contest");
  usePublishPageContext({ type: "contest", label: contest.name, ids: { contest_id: contest.id } });
  return (
    <div className={styles.toolbar}>
      <FlushToolbar label={t("examWorkspace.topBar.tools", "工具")}>
        <ToolbarSpacer />
        <span className={styles.desktopExamNav}>
          {onExport && (
            <>
              <ToolbarDivider />
              <ToolbarSegment
                onClick={onExport}
                aria-label={t("adminLayout.header.exportFiles", "匯出檔案")}
                title={t("adminLayout.header.exportFiles", "匯出檔案")}
              >
                <Download size={15} aria-hidden="true" />
                <span className={styles.actionLabel}>{t("adminLayout.header.exportFiles", "匯出檔案")}</span>
              </ToolbarSegment>
            </>
          )}
        </span>
        <TeacherWorkspaceActions />
      </FlushToolbar>
    </div>
  );
}
