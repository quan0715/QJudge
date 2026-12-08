import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Renew, Screen } from "@carbon/icons-react";
import { formatDateTime } from "@/i18n/dateUtils";
import { Switcher, ToolbarDivider, ToolbarSearch, ToolbarSegment } from "@/shared/ui/kit";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { useLiveMonitoringConnection } from "@/features/contest/hooks/useLiveMonitoringConnection";
import { ExamHeaderActions, ExamWorkspaceSlots } from "../../../ExamWorkspaceSlots";
import { filterProctorRoster, type ProctorOverview, type ProctorRosterFilter } from "../proctorModel";
import { FocusView } from "./FocusView";
import { LiveGrid } from "./LiveGrid";
import { gridLayout, pageOf, resolveFocus, screenRoster, withFocus } from "./liveWorkbenchModel";
import { useLiveTargets } from "./useLiveTargets";
import { formatClockTime } from "../../../clock/clockModel";
import styles from "./LiveWorkbench.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  participants: ContestParticipant[];
  overview: ProctorOverview;
  inExamWindow: boolean;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpenAnswers: (userId: string, order: readonly string[]) => void;
};

const FILTERS: ProctorRosterFilter[] = ["all", "in_progress", "flagged"];

/** The live proctoring desk: every screen in a grid, or one student up close with their panel. */
export function LiveWorkbench({ classroomId, contest, participants, overview, inExamWindow, isRefreshing, onRefresh, onOpenAnswers }: Props) {
  const { t } = useTranslation("contest");
  const slots = useContext(ExamWorkspaceSlots);
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const { transport, state, reconnect } = useLiveMonitoringConnection({ contestId: contest.id, enabled: inExamWindow, role: "subscriber" });
  const { snapshot, error } = useLiveTargets({ contestId: contest.id, enabled: inExamWindow, refreshKey });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProctorRosterFilter>("all");
  // Search and filter narrow the screens; the grid and the strip keep their name order.
  const sharing = useMemo(() => screenRoster(participants, snapshot), [participants, snapshot]);
  const roster = useMemo(() => {
    const matching = new Set(filterProctorRoster(participants, filter, query).map((participant) => String(participant.userId)));
    return sharing.filter((participant) => matching.has(String(participant.userId)));
  }, [participants, sharing, filter, query]);
  const rosterIds = useMemo(() => roster.map((participant) => String(participant.userId)), [roster]);
  const focusId = resolveFocus(searchParams);

  // The grid fits itself to the area and the number of screens; a page holds what stays readable.
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const area = useAreaSize(body);
  const layout = useMemo(() => gridLayout(roster.length, area.width, area.height - PAGER_HEIGHT), [roster.length, area]);
  const size = layout.perPage;

  const location = useLocation();
  const navigate = useNavigate();
  const fromGrid = Boolean((location.state as { fromGrid?: boolean } | null)?.fromGrid);

  // However the single view is left (back button, Esc, the browser's Back), the grid opens on the
  // page of the student who was last on the stage.
  const lastFocus = useRef<{ id: string; ids: readonly string[] } | null>(null);
  useEffect(() => {
    if (focusId) lastFocus.current = { id: focusId, ids: rosterIds };
    else if (lastFocus.current) {
      setPage(pageOf(lastFocus.current.ids, lastFocus.current.id, size));
      lastFocus.current = null;
    }
  }, [focusId, rosterIds, size]);

  // Entering from the grid pushes one entry; switching students replaces it, keeping the mark.
  const focus = (id: string) => setSearchParams((previous) => withFocus(previous, id),
    focusId ? { replace: true, state: location.state } : { state: { fromGrid: true } });
  const back = () => {
    if (fromGrid) navigate(-1);
    else setSearchParams((previous) => withFocus(previous, null), { replace: true });
  };

  const summaryNode = (
    <p className={styles.summary}>
      {t("examWorkspace.proctor.liveSummary", {
        online: overview.onlineCount,
        total: overview.total,
        flagged: overview.flaggedCount,
      })}
    </p>
  );

  const findNode = (
    <div className={styles.find}>
      <ToolbarSearch label={t("examWorkspace.proctor.live.search")} value={query}
        onChange={(value) => { setQuery(value); setPage(0); }} />
      <Switcher label={t(`examWorkspace.proctor.filters.${filter}`)} align="end"
        items={FILTERS.map((value) => ({ id: value, label: t(`examWorkspace.proctor.filters.${value}`), current: value === filter }))}
        onSelect={(id) => { setFilter(id as ProctorRosterFilter); setPage(0); }} />
    </div>
  );

  const controlsNode = (
    <div className={styles.controls}>
      <ToolbarSegment square aria-label={t("adminLayout.header.refresh", "重新整理")} title={t("adminLayout.header.refresh", "重新整理")}
        disabled={isRefreshing} onClick={() => { reconnect(); setRefreshKey((key) => key + 1); void onRefresh(); }}>
        <Renew size={16} aria-hidden="true" />
      </ToolbarSegment>
    </div>
  );

  const portalToHeader = Boolean(slots?.actionHost);

  // Outside the exam there is nothing to watch: the page names where the exam stands and nothing else.
  if (!inExamWindow) {
    return <div className={styles.workbench}>
      <LiveEmpty title={overview.phase === "ended" ? t("examWorkspace.proctor.clockEnded") : t("examWorkspace.proctor.live.notStarted")}
        detail={examWindow(contest)} />
    </div>;
  }
  const nobodySharing = sharing.length === 0 && !focusId;

  return <div className={styles.workbench}>
    {portalToHeader ? (
      <ExamHeaderActions>
        <div className={styles.headerControls} data-flush-edge>
          {summaryNode}
          <ToolbarDivider />
          {!nobodySharing && <>{findNode}<ToolbarDivider /></>}
          {controlsNode}
        </div>
      </ExamHeaderActions>
    ) : (
      <div className={styles.bar}>
        {findNode}
        {summaryNode}
        {controlsNode}
      </div>
    )}
    {error && <p className={styles.notice} role="alert">{error}</p>}
    <div ref={setBody} className={styles.body}>
      {nobodySharing ? <LiveEmpty title={t("examWorkspace.proctor.live.noScreens")} /> : focusId ? (
        <FocusView classroomId={classroomId} contest={contest} roster={roster} participants={participants} snapshot={snapshot}
          transport={transport} state={state} size={size} focusId={focusId} inExamWindow={inExamWindow} onFocus={focus} onBack={back}
          onOpenAnswers={(id) => onOpenAnswers(id, rosterIds)} />
      ) : (
        <LiveGrid roster={roster} snapshot={snapshot} transport={transport} state={state} layout={layout}
          page={page} onPage={setPage} onFocus={focus} />
      )}
    </div>
  </div>;
}

/** The exam's window as one line, e.g. "12月8日 週二 15:03 – 16:33". */
function examWindow(contest: Pick<ContestDetail, "startTime" | "endTime">) {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  const day = (ms: number) => formatDateTime(ms, { month: "long", day: "numeric", weekday: "short" });
  return day(start) === day(end)
    ? `${day(start)} ${formatClockTime(start)} – ${formatClockTime(end)}`
    : `${day(start)} ${formatClockTime(start)} – ${day(end)} ${formatClockTime(end)}`;
}

/** The middle of the desk when there are no screens to show. */
function LiveEmpty({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className={styles.emptyState}>
      <Screen size={32} aria-hidden="true" />
      <h2 className={styles.emptyTitle}>{title}</h2>
      {detail && <p className={styles.emptyDetail}>{detail}</p>}
    </div>
  );
}

/** The grid's pager row under the windows. */
const PAGER_HEIGHT = 44;

/** The element's size, kept current as the window or the sidebar changes it. */
function useAreaSize(element: HTMLElement | null) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return size;
}
