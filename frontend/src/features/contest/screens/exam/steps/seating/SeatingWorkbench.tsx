import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Erase, Save, Screen, FitToScreen, Rotate, Shuffle, Undo, ZoomIn } from "@carbon/icons-react";
import type { DoorSide, SeatGrid, SeatPlan } from "@/core/entities/seatPlan.entity";
import { defaultDoors, doorInView, seatTracks } from "@/features/contest/domain/seatTracks";
import { useContestAdmin } from "@/features/contest/contexts";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { getSeatPlan, saveSeatPlan } from "@/infrastructure/api/repositories";
import { Button, Select, TextInput, Tabs, StatusIndicator, PanelBar, PanelBarTitle, ToolbarDivider, ToolbarSearch, ToolbarSegment } from "@/shared/ui/kit";
import { ExamHeaderActions, useExamBeforeLeave, useOpenStudent } from "../../ExamWorkspaceSlots";
import { assignSeat, brushHints, changeLane, fillVacancies, moveStudent, paintArea, type LaneEdit, type Brush } from "./seatGrid";
import { DeskSymbol } from "../../../../components/SeatMap";
import { FLAGGED_STATUS } from "@/features/contest/constants/statusTones";
import { ProctorFilters, type StatusBucket } from "../proctor/ProctorFilters";
import SeatWorkspace from "./SeatWorkspace";
import SeatExclusions from "./SeatExclusions";
import ClassroomGrid from "./ClassroomGrid";
import ClassroomScene from "./ClassroomScene";
import { roomState, roomTones } from "./roomState";
import styles from "./SeatingWorkbench.module.scss";

const brushes = ["desks", "blocked", "floor", "aisle"] as const;
type SeatFilter = ReturnType<typeof roomState> | "alert" | "all";
type Mode = "layout" | "assign";

// Keep incomplete edits local. Typing "10" must not first shrink the room to one track.
function DimensionInput({ label, value, disabled, onCommit }: {
  label: string; value: number; disabled: boolean; onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return <TextInput label={label} type="number" inputMode="numeric" min={1} max={40} step={1}
    value={draft ?? String(value)} disabled={disabled}
    onChange={event => setDraft(event.currentTarget.value)}
    onBlur={event => {
      const input = event.currentTarget;
      if (input.validity.valid && input.value && input.valueAsNumber !== value) onCommit(input.valueAsNumber);
      setDraft(undefined);
    }}
    onKeyDown={event => {
      if (event.key === "Escape") {
        event.currentTarget.value = String(value);
        event.currentTarget.blur();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (event.currentTarget.reportValidity()) event.currentTarget.blur();
      }
    }} />;
}

export default function SeatingWorkbench({ contestId, editing, onProject }: { contestId: string; editing: boolean; onProject?: () => void }) {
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
  const [managing, setManaging] = useState(false);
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
    pending.current = saveSeatPlan(contestId, { ...draft, doors, version: saved.version })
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
  const occupied = new Set(grid?.flat().filter((cell): cell is string => typeof cell === "string" && cell !== ""));
  const excluded = new Set(draft?.excludedUserIds?.filter(id => byId.has(id)));
  const waiting = [...byId.keys()].filter(id => !excluded.has(id) && !occupied.has(id));
  const ready = participantsLoaded && !participantsStale;
  const seatLabel = (r: number, c: number) => `${r + 1}-${c + 1}`;
  const changePlan = (next: SeatPlan) => {
    if (!draft) return;
    history.current = [...history.current.slice(-19), draft];
    setDraft(next);
  };
  const changeExclusions = (ids: Set<string>) => {
    if (!draft || busy || !ready) return;
    changePlan({
      ...draft, excludedUserIds: [...ids],
      grid: draft.grid.map(line => line.map(seat => seat && ids.has(seat) ? "" : seat)),
    });
    setManaging(false);
  };
  const changeGrid = (next: SeatGrid) => {
    if (draft && grid !== next) changePlan({ ...draft, grid: next });
  };
  const doorOptions = (["left", "right", "none"] as const).map(side => ({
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
        const inAisle = grid[r]?.every(cell => cell === null) || grid.every(item => item[c] === null);
        return inAisle ? null : "";
      })));
    select([Math.min(row, rows - 1), Math.min(col, cols - 1)]);
  };

  const setLane = (edit: LaneEdit) => {
    if (!grid) return;
    const next = changeLane(grid, edit);
    if (grid === next) return;
    changeGrid(next);
    const shift = (i: number) => i <= edit.index ? i : i + (edit.action === "remove" ? -1 : 1);
    select([Math.min(edit.axis === "row" ? shift(row) : row, next.length - 1),
      Math.min(edit.axis === "column" ? shift(col) : col, next[0].length - 1)]);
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
    if (!grid || busy || excluded.has(id) || typeof grid[r][c] !== "string") return;
    changeGrid(moveStudent(grid, r, c, id));
    select([r, c]);
  };
  const zoomLabel = t(fit ? "seating.zoom" : "seating.fit");
  const projection = onProject && <ToolbarSegment square title={t("projection.open")} aria-label={t("projection.open")}
    disabled={busy} onClick={onProject}><Screen /></ToolbarSegment>;
  const current = grid?.[row]?.[col];
  const totals = { desks: 0, floor: 0, aisle: 0, blocked: 0 };
  if (grid) {
    const { rows, columns, typeAt } = seatTracks(grid);
    totals.aisle = rows.aisles.filter(Boolean).length + columns.aisles.filter(Boolean).length;
    grid.forEach((line, r) => line.forEach((_, c) => {
      const type = typeAt(r, c);
      if (type !== "aisle") totals[type]++;
    }));
  }
  const excludedList = editing || matches ? [...excluded].filter(id => !matches || matches.has(id)) : [];
  const waitingList = waiting.filter(id => !matches || matches.has(id));

  return <section className={styles.page}>
    {error && <div role="alert">{t(`seating.${error}`)} <Button onClick={() => { select([0, 0]); reload(v => v + 1); }}>{t("seating.reload")}</Button></div>}
    {participantsStale && <p role="status">{t("seating.stale")}</p>}
    {!grid ? !error && <p role="status">{t("seating.loading")}</p> : <>
      <ExamHeaderActions>
        <div className={styles.tools} data-flush-edge="">
          {planning && projection}
          {!planning && <>
            <ToolbarDivider />
            <ToolbarSearch label={t("seating.search")} value={search} onChange={setSearch} />
            {editing && <>
              <ToolbarDivider />
              {projection}
              <ToolbarSegment aria-label={t("seating.auto")} title={t("seating.auto")} disabled={busy || !ready || !waiting.length || !grid.flat().includes("")}
                onClick={() => changeGrid(fillVacancies(grid, waiting))}><Shuffle /><span>{t("seating.auto")}</span></ToolbarSegment>
            </>}
          </>}
          <div className={editing ? styles.editorActions : styles.monitorActions}>
            <ToolbarDivider />
            <ToolbarSegment square aria-label={zoomLabel} title={zoomLabel} onClick={() => setFit(!fit)}>
              {fit ? <ZoomIn /> : <FitToScreen />}
            </ToolbarSegment>
            <ToolbarSegment square aria-pressed={reverse} aria-label={t("projection.rotate")} title={t("projection.rotate")} onClick={() => setReverse(!reverse)}>
              <Rotate />
            </ToolbarSegment>
            {!editing && projection}
            {editing && <>
              <ToolbarDivider />
              <ToolbarSegment square aria-label={t("seating.undo")} title={t("seating.undo")} disabled={busy || !history.current.length} onClick={undo}><Undo /></ToolbarSegment>
              <ToolbarDivider />
              <ToolbarSegment className={styles.save} title={t("seating.save")} aria-label={t("seating.save")}
                disabled={busy || saved === draft} onClick={() => void save().catch(() => {})}>
                <Save /><span>{t("seating.save")}</span>
              </ToolbarSegment>
            </>}
          </div>
        </div>
      </ExamHeaderActions>
      {!editing && (participantsLoaded ? (
        <ProctorFilters wrap label={t("seating.progress")} buckets={progress} selected={active ? filter : "all"}
          onSelect={key => setFilter(key === filter ? "all" : key)} />
      ) : <p role="status">{t("seating.loading")}</p>)}
      <SeatWorkspace editing={editing}>
        <ClassroomGrid grid={grid} doors={doors} fit={fit} reverse={reverse} busy={busy} tool={planning ? tool : undefined}
          onLane={setLane}
          onPaint={(area, brush) => changeGrid(paintArea(grid, area, brush))}>
          {!planning && <ClassroomScene grid={grid} roster={byId} selected={[row, col]} editing={editing} fit={fit}
            busy={busy} onPick={pick} reverse={reverse} matches={matches} onMove={move} />}
        </ClassroomGrid>
        {(editing || matches?.size === 0 || (participantsLoaded && (waitingList.length > 0 || excludedList.length > 0))) && <aside className={styles.panel}>
          {editing && <div className={styles.editor}>
            <Tabs<Mode> size="sm" label={t("seating.title")} current={mode} onSelect={setMode}
              tabs={[{ key: "layout", label: t("seating.layout") }, { key: "assign", label: t("seating.assign") }]}>
              {planning ? <>
                <div className={styles.brushes} role="group" aria-label={t("seating.layout")}>
                  {brushes.map(brush => <Button key={brush} kind="ghost" aria-pressed={tool === brush}
                    aria-label={t(`seating.${brush === "floor" ? "eraser" : brush}`)} title={t(`seating.${brushHints[brush]}`)} disabled={busy} onClick={() => setTool(brush)}>
                    {brush === "floor" ? <Erase /> : brush === "aisle" ? <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true">
                      <path d="M5 2v16M17 2v16" stroke="currentColor" strokeDasharray="3 2" />
                    </svg> : <DeskSymbol blocked={brush === "blocked"} />}
                    {t(`seating.${brush === "floor" ? "eraser" : brush}`)}
                    <span>{brush === "floor" && `${t("seating.floor")} `}{totals[brush]}</span>
                  </Button>)}
                </div>
                <p className={styles.summary}>{t(tool === "aisle" ? "seating.aisleHint" : "seating.brushHint")}</p>
                <div className={styles.fields}>
                  <div className={styles.dimensions}>
                    <DimensionInput label={t("seating.rows")} value={grid.length} disabled={busy}
                      onCommit={rows => resize(rows, grid[0].length)} />
                    <DimensionInput label={t("seating.columns")} value={grid[0].length} disabled={busy}
                      onCommit={columns => resize(grid.length, columns)} />
                  </div>
                  {(["front", "rear"] as const).map(end => {
                    const label = t(end === "front" ? "seating.frontDoor" : "seating.rearDoor");
                    const currentSide = doorInView(doors[end], reverse);
                    return <div key={end} className={styles.door} role="group" aria-label={label}>
                      <span>{label}</span>
                      {doorOptions.map(({ value, label: sideLabel }) =>
                        <Button key={value} kind="ghost" size="sm" disabled={busy} aria-pressed={value === currentSide}
                          onClick={() => { if (currentSide !== value) changeDoor(end, doorInView(value, reverse)); }}>
                          {sideLabel}
                        </Button>
                      )}
                    </div>;
                  })}
                </div>
                {waiting.length > 0 && ready && <p className={styles.summary}>{t("seating.waiting", { count: waiting.length })}</p>}
              </> : typeof current === "string" ? <div className={styles.fields}>
                <Select label={t("seating.position", { seat: seatLabel(row, col) })} disabled={busy} value={current}
                  options={[{ value: "", label: t("seating.empty") },
                    ...participants.filter(p => !excluded.has(String(p.userId)) &&
                      (!matches || matches.has(String(p.userId)) || String(p.userId) === current))
                      .map(p => ({ value: String(p.userId), label: getParticipantDisplayName(p) }))]}
                  onChange={value => {
                    if (value) move(value, row, col);
                    else changeGrid(assignSeat(grid, row, col, ""));
                  }} />
                {current && byId.has(current) && <Button size="sm" kind="secondary" disabled={busy || !ready}
                  onClick={() => changeExclusions(new Set(excluded).add(current))}>
                  {t("seating.exclude")}
                </Button>}
              </div> : <p>{t("seating.noSeats")}</p>}
            </Tabs>
          </div>}
          {editing && !planning && participantsLoaded && <div className={styles.rosterTools}>
            <div>{t("seating.seatCount", { count: byId.size - excluded.size, assigned: byId.size - excluded.size - waiting.length })}</div>
            <Button size="sm" kind="ghost" aria-haspopup="dialog" disabled={busy || !ready}
              onClick={() => setManaging(true)}>{t("seating.exclusions")}</Button>
            {managing && <SeatExclusions participants={participants} excluded={excluded} occupied={occupied}
              disabled={busy || !ready} onClose={() => setManaging(false)} onApply={changeExclusions} />}
          </div>}
          {matches?.size === 0 && <p role="status">{t("seating.noMatch")}</p>}
          {!planning && participantsLoaded && excludedList.length > 0 && <>
            <PanelBar><PanelBarTitle>{t("seating.excludedCount", { count: excludedList.length })}</PanelBarTitle></PanelBar>
            <div className={styles.counts}>
              {excludedList.map(id => {
                const name = getParticipantDisplayName(byId.get(id)!);
                if (!editing) return <Button key={id} kind="ghost" onClick={() => openStudent?.(id)}>{name}</Button>;
                return <div className={styles.restore} key={id}>
                  <span>{name}</span>
                  <Button kind="ghost" size="sm" disabled={busy || !ready} aria-label={t("seating.restoreName", { name })}
                    onClick={() => changeExclusions(new Set([...excluded].filter(uid => uid !== id)))}>
                    {t("seating.restore")}
                  </Button>
                </div>;
              })}
            </div>
          </>}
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
      </SeatWorkspace>
    </>}
  </section>;
}
