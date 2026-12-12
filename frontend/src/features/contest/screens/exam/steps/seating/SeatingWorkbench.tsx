import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Save, Screen, FitToScreen, Rotate, Shuffle, Undo, ZoomIn } from "@carbon/icons-react";
import type { DoorSide, SeatGrid, SeatPlan } from "@/core/entities/seatPlan.entity";
import { defaultDoors, doorInView } from "@/features/contest/domain/seatTracks";
import { useContestAdmin } from "@/features/contest/contexts";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { getSeatPlan, saveSeatPlan } from "@/infrastructure/api/repositories";
import { Button, Select, Tabs, StatusIndicator, PanelBar, PanelBarTitle, ToolbarDivider, ToolbarSearch, ToolbarSegment } from "@/shared/ui/kit";
import { ExamHeaderActions, useExamBeforeLeave, useOpenStudent } from "../../ExamWorkspaceSlots";
import { applyLayout, assignSeat, changeLane, fillVacancies, layouts, moveStudent, paintArea, type LaneAxis, type Brush } from "./seatGrid";
import { DeskSymbol } from "../../../../components/SeatMap";
import { FLAGGED_STATUS } from "@/features/contest/constants/statusTones";
import { ProctorFilters, type StatusBucket } from "../proctor/ProctorFilters";
import ClassroomGrid from "./ClassroomGrid";
import ClassroomScene from "./ClassroomScene";
import { roomState, roomTones } from "./roomState";
import styles from "./SeatingWorkbench.module.scss";

const brushes = ["desks", "aisle", "blocked"] as const;
type SeatFilter = ReturnType<typeof roomState> | "alert" | "all";
type Mode = "layout" | "assign";

export default function SeatingWorkbench({ contestId, editing, projectionPath }: { contestId: string; editing: boolean; projectionPath?: string }) {
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale } = useContestAdmin();
  const openStudent = useOpenStudent();
  const [saved, setSaved] = useState<SeatPlan>();
  const [draft, setDraft] = useState<SeatPlan>();
  const grid = draft?.grid;
  const doors = draft?.doors ?? defaultDoors;
  const history = useRef<SeatPlan[]>([]);
  const [revision, reload] = useState(0);
  const [error, setError] = useState<"loadError" | "saveError" | "conflict" | "">("");
  const [mode, setMode] = useState<Mode>("layout");
  const [tool, setTool] = useState<Brush>("desks");
  const planning = editing && mode === "layout";
  const [reverse, setReverse] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SeatFilter>("all");
  const [fit, setFit] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<void> | undefined>(undefined);
  const [selected, select] = useState([0, 0]);
  // Undo, resizing or a layout edit can invalidate the previously selected desk.
  const fallback = grid && typeof grid[selected[0]]?.[selected[1]] !== "string"
    ? grid.flat().findIndex(cell => typeof cell === "string") : -1;
  const [row, col] = grid && fallback >= 0
    ? [Math.floor(fallback / grid[0].length), fallback % grid[0].length] : selected;

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const plan = await getSeatPlan(contestId);
        if (!active) return;
        history.current = [];
        setSaved(plan);
        setDraft(plan);
        setError("");
      } catch (failure) {
        if (!active) return;
        if ((failure as { status?: number }).status === 404) {
          setDraft(undefined);
          setSaved(undefined);
        }
        setError("loadError");
      } finally {
        inFlight = false;
      }
    };
    void load();
    const interval = editing ? undefined : window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [contestId, editing, revision]);

  const save = useCallback(async () => {
    if (pending.current) return pending.current;
    if (!saved || !draft || draft === saved) return;
    setBusy(true);
    // Omitting doors preserves the server value, even when undo restored the default layout.
    pending.current = saveSeatPlan(contestId, { grid: draft.grid, doors, version: saved.version })
      .then(plan => { setSaved(plan); setDraft(plan); setError(""); })
      .catch((failure: { status?: number }) => {
        const key = failure.status === 409 ? "conflict" : "saveError";
        setError(key);
        throw new Error(t(`seating.${key}`));
      }).finally(() => { pending.current = undefined; setBusy(false); });
    return pending.current;
  }, [contestId, doors, draft, saved, t]);
  useExamBeforeLeave(editing ? save : undefined);

  const byId = new Map(participants.map(p => [String(p.userId), p]));
  const occupied = new Set(grid?.flat());
  const waiting = [...byId.keys()].filter(id => !occupied.has(id));
  const ready = participantsLoaded && !participantsStale;
  const seatLabel = (r: number, c: number) => `${r + 1}-${c + 1}`;
  const dims = Array.from({ length: 40 }, (_, i) => ({ label: String(i + 1), value: String(i + 1) }));
  const changePlan = (next: SeatPlan) => {
    if (!draft) return;
    history.current = [...history.current.slice(-19), draft];
    setDraft(next);
  };
  const changeGrid = (next: SeatGrid) => {
    if (draft && grid !== next) changePlan({ ...draft, grid: next });
  };
  const doorOptions = (["none", "left", "right"] as const).map(side => ({
    value: side, label: t(`seating.doorSide.${side}`),
  }));
  const changeDoor = (end: "front" | "rear", side: DoorSide) => {
    if (draft) changePlan({ ...draft, doors: { ...doors, [end]: side } });
  };
  const undo = () => {
    const previous = history.current.pop();
    if (previous) {
      setDraft(previous);
      select([Math.min(row, previous.grid.length - 1), Math.min(col, previous.grid[0].length - 1)]);
    }
  };
  const resize = (rows: number, cols: number) => {
    if (!grid) return;
    changeGrid(Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        if (r < grid.length && c < grid[0].length) return grid[r][c];
        const inAisle = grid[r]?.every(cell => cell === null) ||
          (c < grid[0].length && grid.every(line => line[c] === null));
        return inAisle ? null : "";
      })));
    select([Math.min(row, rows - 1), Math.min(col, cols - 1)]);
  };

  const setLane = (axis: LaneAxis, index: number, remove: boolean) => {
    if (!grid) return;
    const next = changeLane(grid, axis, index, remove);
    changeGrid(next);
    select([Math.min(row, next.length - 1), Math.min(col, next[0].length - 1)]);
  };
  const counts = new Map<ReturnType<typeof roomState>, number>();
  for (const person of participants) {
    const status = roomState(person);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const progressOrder = ["missing", "pending", "confirmed", "not_started", "in_progress", "paused", "locked", "submitted"] as const;
  const pick = (r: number, c: number) => {
    if (!grid) return;
    const seat = grid[r][c];
    if (!editing) {
      if (seat) openStudent?.(seat);
      return;
    }
    if (typeof seat === "string") select([r, c]);
  };

  const alerts = participants.filter(needsAttention).length;
  const progress: StatusBucket<SeatFilter>[] = [
    { filter: "all", label: t("seating.progress"), count: participants.length },
  ];
  if (alerts) progress.push({ filter: "alert", label: t("seating.alert"), count: alerts, status: FLAGGED_STATUS });
  for (const key of progressOrder) {
    const count = counts.get(key);
    if (count) progress.push({ filter: key, label: t(`seating.states.${key}`), count, status: roomTones[key] });
  }
  const active = filter === "alert" ? alerts > 0 : filter !== "all" && counts.has(filter);
  const query = planning ? "" : search.trim().toLowerCase();
  const results = participants.filter(p => {
    if (query && ![getParticipantDisplayName(p), p.username].some(name => name?.toLowerCase().includes(query))) return false;
    if (!active) return true;
    return filter === "alert" ? needsAttention(p) : roomState(p) === filter;
  });
  const matches = query || active ? new Set(results.map(p => String(p.userId))) : null;
  const move = (id: string, r: number, c: number) => {
    if (!grid || busy || typeof grid[r][c] !== "string") return;
    changeGrid(moveStudent(grid, r, c, id));
    select([r, c]);
  };
  const zoomLabel = t(fit ? "seating.zoom" : "seating.fit");
  const current = grid?.[row]?.[col];
  const totals = { desks: 0, aisle: 0, blocked: 0 };
  for (const cell of grid?.flat() ?? []) totals[cell === null ? "aisle" : cell === false ? "blocked" : "desks"]++;
  const waitingList = waiting.filter(id => !matches || matches.has(id));

  return <section className={styles.page}>
    {error && <div role="alert">{t(`seating.${error}`)} <Button onClick={() => { select([0, 0]); reload(v => v + 1); }}>{t("seating.reload")}</Button></div>}
    {participantsStale && <p role="status">{t("seating.stale")}</p>}
    {!grid ? !error && <p role="status">{t("seating.loading")}</p> : <>
      <ExamHeaderActions>
        <div className={styles.tools} data-flush-edge="">
          <ToolbarDivider />
          {!planning && <>
            <ToolbarSearch label={t("seating.search")} value={search} onChange={setSearch} />
            <ToolbarDivider />
          </>}
          <ToolbarSegment square aria-label={zoomLabel} title={zoomLabel} onClick={() => setFit(!fit)}>
            {fit ? <ZoomIn /> : <FitToScreen />}
          </ToolbarSegment>
          <ToolbarSegment square aria-pressed={reverse} aria-label={t("seating.flip")} title={t("seating.flip")} onClick={() => setReverse(!reverse)}>
            <Rotate />
          </ToolbarSegment>
          {!planning && projectionPath && <ToolbarSegment square title={t("seating.openProjection")} aria-label={t("seating.openProjection")}
            onClick={() => window.open(projectionPath, "_blank", "noopener,noreferrer")}><Screen /></ToolbarSegment>}
          {editing && <>
            <ToolbarDivider />
            <ToolbarSegment square aria-label={t("seating.undo")} title={t("seating.undo")} disabled={busy || !history.current.length} onClick={undo}><Undo /></ToolbarSegment>
            {!planning && <ToolbarSegment aria-label={t("seating.auto")} title={t("seating.auto")} disabled={busy || !ready || !waiting.length || !grid.flat().includes("")}
              onClick={() => changeGrid(fillVacancies(grid, [...byId.keys()]))}><Shuffle /><span>{t("seating.auto")}</span></ToolbarSegment>}
            <ToolbarDivider />
            <ToolbarSegment className={styles.save} title={t("seating.save")} aria-label={t("seating.save")}
              disabled={busy || saved === draft} onClick={() => void save().catch(() => {})}>
              <Save /><span>{t("seating.save")}</span>
            </ToolbarSegment>
          </>}
        </div>
      </ExamHeaderActions>
      {!editing && (participantsLoaded ? (
        <ProctorFilters wrap label={t("seating.progress")} buckets={progress} selected={active ? filter : "all"}
          onSelect={key => setFilter(key === filter ? "all" : key)} />
      ) : <p role="status">{t("seating.loading")}</p>)}
      <div className={styles.workspace} data-monitor={!editing || undefined}>
        <ClassroomGrid grid={grid} doors={doors} fit={fit} reverse={reverse} busy={busy} tool={planning ? tool : undefined}
          onLane={setLane} onPaint={area => changeGrid(paintArea(grid, area, tool))}>
          {!planning && <ClassroomScene grid={grid} roster={byId} selected={[row, col]} editing={editing} fit={fit}
            busy={busy} onPick={pick} reverse={reverse} matches={matches} onMove={move} />}
        </ClassroomGrid>
        {(editing || matches?.size === 0 || (participantsLoaded && waitingList.length > 0)) && <aside className={styles.panel}>
          {editing && <div className={styles.editor}>
            <Tabs<Mode> size="sm" label={t("seating.title")} current={mode} onSelect={setMode}
              tabs={[{ key: "layout", label: t("seating.layout") }, { key: "assign", label: t("seating.assign") }]}>
              {planning ? <>
                <div className={styles.brushes} role="group" aria-label={t("seating.layout")}>
                  {brushes.map(brush => <Button key={brush} kind="ghost" aria-pressed={tool === brush}
                    aria-label={t(`seating.${brush}`)} title={t("seating.brushHint")} disabled={busy} onClick={() => setTool(brush)}>
                    {brush === "aisle" ? <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true">
                      <path d="M5 2v16M17 2v16" stroke="currentColor" strokeDasharray="3 2" />
                    </svg> : <DeskSymbol blocked={brush === "blocked"} />}
                    {t(`seating.${brush}`)}<span>{totals[brush]}</span>
                  </Button>)}
                </div>
                <div className={styles.fields}>
                  <div className={styles.dimensions}>
                    <Select label={t("seating.rows")} value={String(grid.length)} options={dims} disabled={busy}
                      onChange={v => resize(Number(v), grid[0].length)} />
                    <Select label={t("seating.columns")} value={String(grid[0].length)} options={dims} disabled={busy}
                      onChange={v => resize(grid.length, Number(v))} />
                  </div>
                  <div className={styles.dimensions}>
                    {(["front", "rear"] as const).map(end =>
                      <Select key={end} label={t(end === "front" ? "seating.frontDoor" : "seating.rearDoor")}
                        value={doorInView(doors[end], reverse)} options={doorOptions} disabled={busy}
                        onChange={side => changeDoor(end, doorInView(side, reverse))} />
                    )}
                  </div>
                  <div className={styles.presets}>
                    {layouts.map(layout => {
                      const next = applyLayout(grid, layout);
                      const selected = next?.length === grid.length && next[0].length === grid[0].length &&
                        next.every((line, r) => line.every((seat, c) => grid[r][c] === seat));
                      return <Button key={layout} kind="ghost" aria-pressed={selected} disabled={!next || busy}
                        onClick={() => {
                          if (!next || selected) return;
                          changeGrid(next);
                          select([0, 0]);
                        }}>{t(`seating.templates.${layout}`)}</Button>;
                    })}
                  </div>
                </div>
                {waiting.length > 0 && ready && <p className={styles.summary}>{t("seating.waiting", { count: waiting.length })}</p>}
              </> : typeof current === "string" ? <div className={styles.fields}>
                <Select label={t("seating.position", { seat: seatLabel(row, col) })} disabled={busy} value={current}
                  options={[{ value: "", label: t("seating.empty") },
                    ...participants.filter(p => !matches || matches.has(String(p.userId)) || String(p.userId) === current)
                      .map(p => ({ value: String(p.userId), label: getParticipantDisplayName(p) }))]}
                  onChange={value => {
                    if (value) move(value, row, col);
                    else changeGrid(assignSeat(grid, row, col, ""));
                  }} />
              </div> : <p>{t("seating.noSeats")}</p>}
            </Tabs>
          </div>}
          {matches?.size === 0 && <p role="status">{t("seating.noMatch")}</p>}
          {!planning && participantsLoaded && waitingList.length > 0 && <>
            <PanelBar><PanelBarTitle>{t("seating.waiting", { count: waitingList.length })}</PanelBarTitle></PanelBar>
            <div className={styles.counts}>
              {waitingList.map(id => {
                const person = byId.get(id)!;
                const state = roomState(person);
                return <Button key={id} kind="ghost" disabled={busy || (editing && typeof current !== "string")} onClick={() => editing ? move(id, row, col) : openStudent?.(id)}>
                  {getParticipantDisplayName(person)}
                  {!editing && <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>}
                </Button>;
              })}
            </div>
          </>}
        </aside>}
      </div>
    </>}
  </section>;
}
