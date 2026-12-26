import { InformationFilled as Information, Close, Settings, Time } from "@popcornt/ui";
import { Trophy } from "@/shared/ui/kit/StudentIcons";
import { codingAnswerState } from "../../domain/studentAnswerState";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams, useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AppShell,
  AppShellSidePanel,
  AppShellRailButton,
  PanelBar,
  PanelBarTitle,
  ToolbarSpacer,
  Dialog,
  DialogBar,
  DialogBody,
  DialogClose,
  DialogTitle,
  ToolbarSegment,
  useAppShellDrawer,
} from "@/shared/ui/kit";
import { useContest } from "../../contexts/ContestContext";
import { useContestRuntimeNavigator } from "../../contexts/useContestRuntimeNavigator";
import { getExamPreviewReceiptPath, getExamReceiptPath } from "../../domain/contestRoutePolicy";
import { isContestParticipant } from "../../domain/contestRuntimePolicy";
import type { StudentPrimaryAction } from "../studentDashboard/studentDashboardState";
import { ExamClock, StudentExamAction, StudentExamSidebar, StudentExamTool } from "./StudentExamSidebar";
import { ExamMonitoringIndicator } from "./ExamMonitoringIndicator";
import { StudentRailTools } from "./StudentRailTools";
import { DOCKED_PANEL_WIDTH, useDockedPanelWidth } from "@/features/app/components/workspace/useDockedPanelWidth";
import sidebarStyles from "./StudentExamSidebar.module.scss";
import { type ExamHandInHandler } from "./ExamHandIn";
import { ExamHandInProvider } from "./ExamHandInProvider";
import { ExamStandingsPanel } from "./ExamStandingsPanel";
import { useRehearsalHandIn } from "../../hooks/useRehearsalHandIn";
import { useIndividualDeadline } from "../../hooks/useIndividualDeadline";
import { ExamInfoPanel } from "./ExamInfoPanel";
import { ExamSettingsPanel } from "./ExamSettingsPanel";
import { AnswerRailTarget, ExamRailTarget, SubmissionTarget } from "./examRailTarget";
import { ExamSettingsProvider } from "./ExamSettingsProvider";
import { buildStudentRailItems, type StudentRailId } from "./studentRail";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { ExamTourOffer } from "./ExamTourOffer";
import { startExamTour } from "./examTour";
import styles from "./StudentExamWorkspace.module.scss";

const railIcon = (id: StudentRailId) =>
  id === "submissions" ? <Time size={18} /> : id === "info" ? <Information size={18} /> : id === "settings" ? <Settings size={18} /> : <Trophy size={18} />;

function DrawerTool(props: Parameters<typeof StudentExamTool>[0]) {
  const drawer = useAppShellDrawer();
  return (
    <StudentExamTool
      {...props}
      onClick={() => {
        drawer.close();
        props.onClick();
      }}
    />
  );
}

function RailButton(props: Parameters<typeof AppShellRailButton>[0]) {
  const drawer = useAppShellDrawer();
  return (
    <AppShellRailButton
      {...props}
      onClick={() => {
        if (drawer.open) drawer.close();
        props.onClick();
      }}
    />
  );
}

export type OutletActions = {
  onEndExam?: (workspace?: boolean) => Promise<boolean>;
  onStartExam?: () => void;
  refreshContest?: () => Promise<void>;
} | null;

export function StudentExamWorkspace({ children, preview = false }: { children: ReactNode; preview?: boolean }) {
  const { t } = useTranslation("contest");
  const { contest } = useContest();
  const navigator = useContestRuntimeNavigator();
  const { classroomId, contestId } = useParams();
  const handInTrial = useRehearsalHandIn(contestId);
  const navigate = useNavigate();
  const location = useLocation();
  const actions = useOutletContext<OutletActions>();
  const [answerRail, setAnswerRail] = useState<HTMLDivElement | null>(null);
  const [historyPanel, setHistoryPanel] = useState<HTMLDivElement | null>(null);
  const [examRail, setExamRail] = useState<HTMLDivElement | null>(null);
  const [selected, select] = useState<StudentRailId | null>(null);
  const [folded, setFolded] = useState<boolean>();
  const [resized, setResized] = useState(false);
  const [viewport, setViewport] = useState(() => window.innerWidth);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const [panelWidth, setPanelWidth] = useDockedPanelWidth("edu_exam_panel_width");
  const narrow = useMediaQuery("(max-width: 672px)");
  const wide = useMediaQuery("(min-width: 1280px)");
  const [tourStartedFor, setTourStartedFor] = useState<string>();
  const tour = useRef<ReturnType<typeof startExamTour>>(undefined);
  const frame = useRef(0);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      tour.current?.destroy();
    },
    [location.pathname],
  );
  const timeUp = useIndividualDeadline(contest);
  if (!contest || !classroomId || !contestId) return <>{children}</>;

  const base = "/classrooms/" + classroomId + "/contest/" + contestId;
  const onSolveRoute = preview || location.pathname.startsWith(base + "/solve");
  const blocked = !preview && !!contest.individualDurationMinutes &&
    (contest.examStatus !== "in_progress" || !contest.deadlineAt || !Number.isFinite(Date.parse(contest.deadlineAt)) || timeUp);
  // At a personal cutoff the editor closes before the server may confirm hand-in.
  // Only the resulting overview visit should open a receipt on the next poll.
  const awaitingReceipt = location.pathname === base && location.state?.awaitingReceipt === contestId;
  if (!preview && (onSolveRoute || awaitingReceipt) && contest.examStatus === "submitted") {
    return <Navigate to={getExamReceiptPath(classroomId, contestId)} replace />;
  }
  if (blocked && onSolveRoute) {
    const pending = timeUp && contest.examStatus === "in_progress";
    return <Navigate to={base} replace state={pending ? { awaitingReceipt: contestId } : null} />;
  }
  if (!blocked && !onSolveRoute && isContestParticipant(contest) && contest.examStatus === "in_progress") {
    return <Navigate to={base + "/solve"} replace />;
  }
  // Outside answering time the exam page and the report are single pages with their own top bar.
  if (!onSolveRoute) return <>{children}</>;
  const onPrimary = (action: StudentPrimaryAction) => {
    if (action.kind === "attendance") navigate(base + "/attendance/scan?purpose=" + action.purpose);
    else if (action.kind === "answer") navigate(base + "/solve");
    else actions?.onStartExam?.();
  };
  const sidebarProps = { contest, preview, onSolveRoute, onPrimary };

  const fallback: ExamHandInHandler | null =
    contest.contestType === "coding" && contest.examStatus === "in_progress" && (preview || actions?.onEndExam)
      ? {
          items: () =>
            (navigator?.items ?? []).flatMap((item) => {
              if (item.kind !== "coding") return [];
              if (!navigator) return [];
              return [{ id: item.data.id, label: item.data.label, state: codingAnswerState(item.data, navigator).state }];
            }),
          jumpTo: (id) => {
            const index = navigator?.items.findIndex((item) => item.data.id === id);
            if (index != null && index >= 0) navigator?.onSelect(index);
          },
          submit: preview ? handInTrial : () => actions!.onEndExam!(true),
          receiptPath: (preview ? getExamPreviewReceiptPath : getExamReceiptPath)(classroomId, contestId),
        }
      : null;

  const ids = buildStudentRailItems(contest, preview);
  const historyRail = contest.contestType === "coding" && !narrow;
  if (historyRail) ids.unshift("submissions");
  const active = selected && ids.includes(selected) ? selected : null;
  const label = (id: StudentRailId) =>
    id === "submissions" ? t("studentWorkspace.coding.records", "提交紀錄") : id === "info"
      ? t("studentWorkspace.info", "說明")
      : id === "settings"
        ? t("studentWorkspace.examSettings", "考試設定")
        : t("workspace.standings.title", "排行榜");
  const tourAttempt = preview ? location.key : contest.examStatus === "in_progress" ? contest.startedAt : undefined;
  const startTour = () => {
    setTourStartedFor(tourAttempt);
    cancelAnimationFrame(frame.current);
    tour.current?.destroy();
    select(null);
    frame.current = requestAnimationFrame(() => {
      tour.current = startExamTour(document.body, t, contest.contestType === "coding");
    });
  };
  const content =
    active === "submissions" ? (
      <div className={styles.historyPanel} ref={setHistoryPanel} />
    ) : active === "info" ? (
      <ExamInfoPanel contest={contest} onStartTour={startTour} />
    ) : active === "settings" ? (
      <ExamSettingsPanel />
    ) : (
      <ExamStandingsPanel contestId={contestId} />
    );
  const panel = active && (
    <>
      <PanelBar>
        <PanelBarTitle>{label(active)}</PanelBarTitle>
        <ToolbarSpacer />
        <ToolbarSegment square aria-label={t("common:button.close")} onClick={() => select(null)}>
          <Close />
        </ToolbarSegment>
      </PanelBar>
      <div className={styles.panel}>{content}</div>
    </>
  );
  // An open panel takes the sidebar's room, so the answer card keeps its width.
  const sidebarFolded = Boolean(active && !narrow) || (folded ?? !wide);
  const toggleSidebar = () => {
    if (active) select(null);
    setFolded(!sidebarFolded);
  };
  // Reserve the two rails and enough space for a stacked answer on smaller screens.
  const maxPanelWidth = Math.max(DOCKED_PANEL_WIDTH.min, Math.min(DOCKED_PANEL_WIDTH.max, viewport - 2 * 48 - 320));
  const preferredWidth = resized ? panelWidth : Math.min(panelWidth, Math.max(DOCKED_PANEL_WIDTH.min, viewport - 2 * 48 - 600));

  const shell = (
    <ExamHandInProvider fallback={fallback}>
      <ExamSettingsProvider>
      <AppShellSidePanel
        label={active ? label(active) : ""}
        content={!narrow && panel}
        width={Math.min(preferredWidth, maxPanelWidth)}
        minWidth={DOCKED_PANEL_WIDTH.min}
        maxWidth={maxPanelWidth}
        onResize={(width) => { setResized(true); setPanelWidth(width); }}
      >
        <AppShell
          flush
          className={styles.examShell}
          compactSidebar={{ collapsed: sidebarFolded, onToggle: toggleSidebar }}
          sidebarBrand={
            <h2 className={sidebarStyles.dockedTitle} title={contest.name}>{contest.name}</h2>
          }
          sidebar={<StudentExamSidebar {...sidebarProps} />}
          topBar={
            <div className={styles.mobileBar}>
              <ExamClock contest={contest} preview={preview} variant="bar" />
              <StudentExamAction {...sidebarProps} variant="bar" />
            </div>
          }
          mobileDrawer={
            <div className={sidebarStyles.drawer}>
              <StudentExamSidebar
                {...sidebarProps}
                inDrawer
                tools={
                  ids.length > 0 &&
                  ids.map((id) => <DrawerTool key={id} icon={railIcon(id)} label={label(id)} onClick={() => select(id)} />)
                }
              />
            </div>
          }
          rail={!narrow && (
            <div className={styles.rail} data-exam-tour="rail">
              <StudentExamAction {...sidebarProps} variant="rail" />
              {!preview && contest.examStatus === "in_progress" && <ExamMonitoringIndicator contest={contest} />}
              <div className={styles.examRail} ref={setExamRail} />
              {contest.contestType === "paper_exam" && <div className={styles.answerRail} ref={setAnswerRail} />}
              {ids.map((id) => (
                <RailButton
                  key={id}
                  icon={railIcon(id)}
                  label={label(id)}
                  selected={active === id}
                  onClick={() => select(active === id ? null : id)}
                />
              ))}
              <StudentRailTools contest={contest} onHelp={startTour} />
            </div>
          )}
        >
          <div className={styles.card} data-exam-tour="answer">
            {tourAttempt && tourStartedFor !== tourAttempt && !active && (
              <ExamTourOffer key={tourAttempt} contestId={contestId} attempt={tourAttempt}
                preview={preview} onStart={startTour} />
            )}
            <ExamRailTarget.Provider value={narrow ? null : examRail}>
              <SubmissionTarget.Provider value={historyRail ? historyPanel : undefined}>
                <AnswerRailTarget.Provider value={narrow ? null : answerRail}>{children}</AnswerRailTarget.Provider>
              </SubmissionTarget.Provider>
            </ExamRailTarget.Provider>
          </div>
        </AppShell>
        {narrow && active && (
          <Dialog open onClose={() => select(null)} size="lg" className={styles.sheet}>
            <DialogBar>
              <DialogTitle>{label(active)}</DialogTitle>
              <DialogClose label={t("common:button.close")} />
            </DialogBar>
            <DialogBody>{content}</DialogBody>
          </Dialog>
        )}
      </AppShellSidePanel>
      </ExamSettingsProvider>
    </ExamHandInProvider>
  );
  return shell;
}
