import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Renew } from "@carbon/icons-react";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { useLiveMonitoringConnection } from "@/features/contest/hooks/useLiveMonitoringConnection";
import { ExamHeaderActions, ExamWorkspaceSlots } from "../../../ExamWorkspaceSlots";
import type { ProctorOverview } from "../proctorModel";
import { FocusView } from "./FocusView";
import { LiveGrid } from "./LiveGrid";
import { pageOf, resolveFocus, screenRoster, withFocus, type GridSize } from "./liveWorkbenchModel";
import { useLiveTargets } from "./useLiveTargets";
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

const SIZES: GridSize[] = [4, 9];

/** The live proctoring desk: every screen in a grid, or one student up close with their panel. */
export function LiveWorkbench({ classroomId, contest, participants, overview, inExamWindow, isRefreshing, onRefresh, onOpenAnswers }: Props) {
  const { t } = useTranslation("contest");
  const slots = useContext(ExamWorkspaceSlots);
  const [searchParams, setSearchParams] = useSearchParams();
  const [size, setSize] = useState<GridSize>(4);
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const { transport, state, reconnect } = useLiveMonitoringConnection({ contestId: contest.id, enabled: inExamWindow, role: "subscriber" });
  const { snapshot, error } = useLiveTargets({ contestId: contest.id, enabled: inExamWindow, refreshKey });
  const roster = useMemo(() => screenRoster(participants, snapshot), [participants, snapshot]);
  const rosterIds = useMemo(() => roster.map((participant) => String(participant.userId)), [roster]);
  const focusId = resolveFocus(searchParams);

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

  const controlsNode = (
    <div className={styles.controls}>
      {!focusId && (
        <div className={styles.sizes} role="group" aria-label={t("examWorkspace.proctor.live.grid")}>
          {SIZES.map((value) => (
            <button key={value} type="button" className={styles.squareButton} aria-pressed={size === value}
              onClick={() => { setSize(value); setPage(0); }}>
              {t(value === 4 ? "proctoringPanel.fourView" : "proctoringPanel.nineView", value === 4 ? "4 格" : "9 格")}
            </button>
          ))}
        </div>
      )}
      <button type="button" className={styles.squareButton} aria-label={t("adminLayout.header.refresh", "重新整理")}
        disabled={isRefreshing} onClick={() => { reconnect(); setRefreshKey((key) => key + 1); void onRefresh(); }}>
        <Renew size={16} aria-hidden="true" />
      </button>
    </div>
  );

  const portalToHeader = Boolean(slots?.actionHost);

  return <div className={styles.workbench}>
    {portalToHeader ? (
      <ExamHeaderActions>
        <div className={styles.headerControls}>
          {summaryNode}
          <span className={styles.headerDivider} aria-hidden="true" />
          {controlsNode}
        </div>
      </ExamHeaderActions>
    ) : (
      <div className={styles.bar}>
        {summaryNode}
        {controlsNode}
      </div>
    )}
    {!inExamWindow && <p className={styles.notice} role="status">{t("examWorkspace.proctor.liveOutsideWindow")}</p>}
    {inExamWindow && error && <p className={styles.notice} role="alert">{error}</p>}
    <div className={styles.body}>
      {focusId ? (
        <FocusView classroomId={classroomId} contest={contest} roster={roster} participants={participants} snapshot={snapshot}
          transport={transport} state={state} size={size} focusId={focusId} inExamWindow={inExamWindow} onFocus={focus} onBack={back}
          onOpenAnswers={(id) => onOpenAnswers(id, rosterIds)} />
      ) : (
        <LiveGrid roster={roster} snapshot={snapshot} transport={transport} state={state} size={size}
          page={page} hideEmpty={!inExamWindow} onPage={setPage} onFocus={focus} />
      )}
    </div>
  </div>;
}
