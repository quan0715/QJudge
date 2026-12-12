import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ColumnInsert, Save, Screen, FitToScreen, Cursor_1, Grid, Road, Rotate, RowInsert, Shuffle, Undo, ZoomIn } from "@carbon/icons-react";
import type { SeatGrid, SeatPlan } from "@/core/entities/seatPlan.entity";
import { useContestAdmin } from "@/features/contest/contexts";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { getSeatPlan, saveSeatPlan } from "@/infrastructure/api/repositories";
import { Button, Select, StatusIndicator, PanelBar, PanelBarTitle, PanelBarMeta, ToolbarDivider, ToolbarSearch, ToolbarSegment } from "@/shared/ui/kit";
import { ExamHeaderActions, useExamBeforeLeave, useOpenStudent } from "../../ExamWorkspaceSlots";
import { applyLayout, assignSeat, changeLane, fillVacancies, layouts, moveStudent, paintArea, seatArea, type LaneAxis, type RoomTool } from "./seatGrid";
import ClassroomScene from "./ClassroomScene";
import { roomState, roomTones } from "./roomState";
import styles from "./SeatingWorkbench.module.scss";

const tools = [
  { tool: "pick", label: "pick", Icon: Cursor_1 },
  { tool: "desks", label: "drawSeats", Icon: Grid },
  { tool: "aisle", label: "markAisles", Icon: Road },
] as const;
const sampleGrid = Array.from({ length: 4 }, () => Array(6).fill(""));
const presets = layouts.map(layout => ({ layout, sample: applyLayout(sampleGrid, layout)! }));

export default function SeatingWorkbench({ contestId, editing, projectionPath }: { contestId: string; editing: boolean; projectionPath?: string }) {
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale } = useContestAdmin();
  const openStudent = useOpenStudent();
  const [saved, setSaved] = useState<SeatPlan>();
  const [grid, setGrid] = useState<SeatGrid>();
  const history = useRef<SeatGrid[]>([]);
  const [revision, reload] = useState(0);
  const [error, setError] = useState<"loadError" | "saveError" | "conflict" | "">("");
  const [tool, setTool] = useState<RoomTool>("pick");
  const [reverse, setReverse] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReturnType<typeof roomState> | "alert" | "all">("all");
  const [fit, setFit] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<void> | undefined>(undefined);
  const [[row, col], select] = useState([0, 0]);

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
        setGrid(plan.grid);
        setError("");
      } catch (failure) {
        if (!active) return;
        if ((failure as { status?: number }).status === 404) {
          setGrid(undefined);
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
    if (!saved || !grid || grid === saved.grid) return;
    setBusy(true);
    pending.current = saveSeatPlan(contestId, { version: saved.version, grid })
      .then(plan => { setSaved(plan); setGrid(plan.grid); setError(""); })
      .catch((failure: { status?: number }) => {
        const key = failure.status === 409 ? "conflict" : "saveError";
        setError(key);
        throw new Error(t(`seating.${key}`));
      }).finally(() => { pending.current = undefined; setBusy(false); });
    return pending.current;
  }, [contestId, grid, saved, t]);
  useExamBeforeLeave(editing ? save : undefined);

  const byId = new Map(participants.map(p => [String(p.userId), p]));
  const occupied = new Set(grid?.flat());
  const waiting = [...byId.keys()].filter(id => !occupied.has(id));
  const ready = participantsLoaded && !participantsStale;
  const seatLabel = (r: number, c: number) => `${r + 1}-${c + 1}`;
  const dims = Array.from({ length: 40 }, (_, i) => ({ label: String(i + 1), value: String(i + 1) }));
  const remember = () => {
    if (grid) history.current = [...history.current.slice(-19), grid];
  };
  const changeGrid = (next: SeatGrid) => {
    if (grid === next) return;
    remember();
    setGrid(next);
  };
  const undo = () => {
    const previous = history.current.pop();
    if (previous) {
      setGrid(previous);
      select([Math.min(row, previous.length - 1), Math.min(col, previous[0].length - 1)]);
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

  const setLane = (axis: LaneAxis, remove: boolean) => {
    if (!grid) return;
    const index = axis === "row" ? row : col;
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
    select([r, c]);
    if (tool !== "pick") {
      const cell = { row: r, col: c };
      changeGrid(paintArea(grid, seatArea(cell, cell), tool));
    }
  };
  const rowLane = grid?.[row]?.every(cell => cell === null) ?? false;
  const colLane = grid?.every(line => line[col] === null) ?? false;

  const alerts = participants.filter(needsAttention).length;
  const active = filter === "alert" ? alerts > 0 : filter !== "all" && counts.has(filter);
  const query = search.trim().toLowerCase();
  const results = participants.filter(p => {
    if (query && ![getParticipantDisplayName(p), p.username].some(name => name?.toLowerCase().includes(query))) return false;
    if (!active) return true;
    return filter === "alert" ? needsAttention(p) : roomState(p) === filter;
  });
  const matches = query || active ? new Set(results.map(p => String(p.userId))) : null;
  const move = (id: string, r: number, c: number) => {
    if (!grid || busy) return;
    changeGrid(moveStudent(grid, r, c, id));
    select([r, c]);
  };
  const zoomLabel = t(fit ? "seating.zoom" : "seating.fit");
  const current = grid?.[row]?.[col];
  const seatCount = grid?.flat().filter(cell => cell !== null).length;
  const waitingList = waiting.filter(id => !matches || matches.has(id));

  return <section className={styles.page}>
    {error && <div role="alert">{t(`seating.${error}`)} <Button onClick={() => { select([0, 0]); reload(v => v + 1); }}>{t("seating.reload")}</Button></div>}
    {participantsStale && <p role="status">{t("seating.stale")}</p>}
    {!grid ? !error && <p role="status">{t("seating.loading")}</p> : <>
      <ExamHeaderActions>
        <div className={styles.tools} data-flush-edge="">
          <ToolbarDivider />
          <ToolbarSearch label={t("seating.search")} value={search} onChange={setSearch} />
          <ToolbarDivider />
          <ToolbarSegment square aria-label={zoomLabel} title={zoomLabel} onClick={() => setFit(!fit)}>
            {fit ? <ZoomIn /> : <FitToScreen />}
          </ToolbarSegment>
          <ToolbarSegment square aria-pressed={reverse} aria-label={t("seating.flip")} title={t("seating.flip")} onClick={() => setReverse(!reverse)}>
            <Rotate />
          </ToolbarSegment>
          {projectionPath && <ToolbarSegment square title={t("seating.openProjection")} aria-label={t("seating.openProjection")}
            onClick={() => window.open(projectionPath, "_blank", "noopener,noreferrer")}><Screen /></ToolbarSegment>}
          {editing && <>
            <ToolbarDivider />
            <ToolbarSegment square aria-label={t("seating.undo")} title={t("seating.undo")} disabled={busy || !history.current.length} onClick={undo}><Undo /></ToolbarSegment>
            <ToolbarSegment aria-label={t("seating.auto")} title={t("seating.auto")} disabled={busy || !ready || !waiting.length || !grid.flat().includes("")}
              onClick={() => changeGrid(fillVacancies(grid, [...byId.keys()]))}><Shuffle /><span>{t("seating.auto")}</span></ToolbarSegment>
            <ToolbarDivider />
            <ToolbarSegment className={styles.save} title={t("seating.save")} aria-label={t("seating.save")}
              disabled={busy || saved?.grid === grid} onClick={() => void save().catch(() => {})}>
              <Save /><span>{t("seating.save")}</span>
            </ToolbarSegment>
          </>}
        </div>
      </ExamHeaderActions>
      <div className={styles.workspace} data-monitor={!editing || undefined}>
        <ClassroomScene grid={grid} roster={byId} selected={[row, col]} editing={editing} fit={fit} busy={busy} onPick={pick}
          reverse={reverse} matches={matches} onMove={move}
          tool={editing ? tool : "pick"} onPaint={(area, brush) => {
            changeGrid(paintArea(grid, area, brush));
            select([area.top, area.left]);
          }} />
        <aside className={styles.panel}>
          {editing ? <>
            <PanelBar>
              <PanelBarTitle>{t("seating.layout")}</PanelBarTitle>
              <PanelBarMeta>{seatCount} {t("seating.seatUnit")}</PanelBarMeta>
            </PanelBar>
            <div className={styles.fields}>
              <div className={styles.brushes} role="group" aria-label={t("seating.layout")}>
                {tools.map(({ tool: mode, label, Icon }) =>
                  <Button kind="ghost" key={mode} aria-pressed={tool === mode} disabled={busy}
                    title={t(mode === "pick" ? "seating.pick" : "seating.brushHint")} onClick={() => setTool(mode)}>
                    <Icon />{t(`seating.${label}`)}
                  </Button>)}
              </div>
              <div className={styles.layouts}>
                {presets.map(({ layout, sample }) => {
                  const next = applyLayout(grid, layout);
                  const selected = next?.length === grid.length && next[0].length === grid[0].length &&
                    next.every((line, r) => line.every((seat, c) => grid[r][c] === seat));
                  return <Button key={layout} kind="ghost" aria-pressed={selected} disabled={!next || busy}
                    onClick={() => {
                      if (!next || selected) return;
                      changeGrid(next);
                      select([0, 0]);
                      setTool("pick");
                    }}>
                    <span aria-hidden="true" className={styles.sample} style={{gridTemplateColumns: `repeat(${sample[0].length}, 1fr)`}}>
                      {sample.flat().map((cell, i) => <i key={i} data-path={cell === null || undefined} />)}
                    </span>
                    {t(`seating.templates.${layout}`)}
                  </Button>;
                })}
              </div>
              <div className={styles.dimensions}>
                <Select label={t("seating.rows")} value={String(grid.length)} options={dims} disabled={busy}
                  onChange={v => resize(Number(v), grid[0].length)} />
                <Select label={t("seating.columns")} value={String(grid[0].length)} options={dims} disabled={busy}
                  onChange={v => resize(grid.length, Number(v))} />
              </div>
            </div>
            {tool !== "pick" ? <p className={styles.hint}>{t("seating.brushHint")}</p> : <>
              <PanelBar>
                <PanelBarTitle>{t("seating.position", { seat: seatLabel(row, col) })}</PanelBarTitle>
                <PanelBarMeta>{current === null ? t("seating.path") : ""}</PanelBarMeta>
              </PanelBar>
              <div className={styles.fields}>
                <Select hideLabel label={t("seating.occupant")} disabled={busy} value={current ?? "aisle"}
                  options={[{ value: "aisle", label: t("seating.path") }, { value: "", label: t("seating.empty") },
                    ...participants.filter(p => !matches || matches.has(String(p.userId)) || String(p.userId) === current)
                      .map(p => ({ value: String(p.userId), label: getParticipantDisplayName(p) }))]}
                  onChange={value => {
                    if (value && value !== "aisle") move(value, row, col);
                    else changeGrid(assignSeat(grid, row, col, value === "aisle" ? null : ""));
                  }} />
                <div className={styles.lanes}>
                  <Button kind="ghost" disabled={busy || (rowLane ? grid.length === 1 : grid.length >= 40)} onClick={() => setLane("row", rowLane)}>
                    <RowInsert />{t(rowLane ? "seating.closeRow" : reverse ? "seating.addAbove" : "seating.addRow")}</Button>
                  <Button kind="ghost" disabled={busy || (colLane ? grid[0].length === 1 : grid[0].length >= 40)} onClick={() => setLane("column", colLane)}>
                    <ColumnInsert />{t(colLane ? "seating.closeColumn" : reverse ? "seating.addLeft" : "seating.addColumn")}</Button>
                </div>
              </div>
            </>}
          </> : <>
            <PanelBar><PanelBarTitle>{t("seating.progress")}</PanelBarTitle><PanelBarMeta>{participants.length}</PanelBarMeta></PanelBar>
            <div className={styles.counts}>
              {!participantsLoaded && <p>{t("seating.loading")}</p>}
              {alerts > 0 && <Button kind="ghost" aria-pressed={filter === "alert"} onClick={() => setFilter(filter === "alert" ? "all" : "alert")}>
                <StatusIndicator tone="warning">{t("seating.alert")}</StatusIndicator><b>{alerts}</b>
              </Button>}
              {progressOrder.filter(key => counts.has(key)).map(key =>
                <Button key={key} kind="ghost" aria-pressed={filter === key} onClick={() => setFilter(filter === key ? "all" : key)}>
                  <StatusIndicator {...roomTones[key]}>{t(`seating.states.${key}`)}</StatusIndicator><b>{counts.get(key)}</b>
                </Button>
              )}
            </div>
          </>}
          {matches?.size === 0 && <p role="status">{t("seating.noMatch")}</p>}
          {participantsLoaded && waitingList.length > 0 && <>
            <PanelBar><PanelBarTitle>{t("seating.waiting", { count: waitingList.length })}</PanelBarTitle></PanelBar>
            <div className={styles.counts}>
              {waitingList.map(id => {
                const person = byId.get(id)!;
                const state = roomState(person);
                return <Button key={id} kind="ghost" disabled={busy || (editing && tool !== "pick")} onClick={() => editing ? move(id, row, col) : openStudent?.(id)}>
                  {getParticipantDisplayName(person)}
                  {!editing && <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>}
                </Button>;
              })}
            </div>
          </>}
        </aside>
      </div>
    </>}
  </section>;
}
