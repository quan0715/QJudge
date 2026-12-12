import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ColumnInsert, Cube, Floorplan, Grid, Road, RowInsert, Save, Shuffle, Undo } from "@carbon/icons-react";
import type { SeatGrid, SeatPlan } from "@/core/entities/seatPlan.entity";
import { useContestAdmin } from "@/features/contest/contexts";
import { getParticipantDisplayName } from "@/features/contest/domain/participantRoster";
import { getSeatPlan, saveSeatPlan } from "@/infrastructure/api/repositories";
import { Button, Select, StatusIndicator } from "@/shared/ui/kit";
import { useExamBeforeLeave, useOpenStudent } from "../../ExamWorkspaceSlots";
import { assignSeat, changeLane, fillVacancies, type LaneAxis } from "./seatGrid";
import ClassroomScene from "./ClassroomScene";
import { roomState, roomTones } from "./roomState";
import styles from "./SeatingWorkbench.module.scss";

export default function SeatingWorkbench({ contestId, editing }: { contestId: string; editing: boolean }) {
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale } = useContestAdmin();
  const openStudent = useOpenStudent();
  const [saved, setSaved] = useState<SeatPlan>();
  const [grid, setGrid] = useState<SeatGrid>();
  const history = useRef<SeatGrid[]>([]);
  const [revision, reload] = useState(0);
  const [error, setError] = useState<"loadError" | "saveError" | "conflict" | "">("");
  const [markAisles, setMarkAisles] = useState(false);
  const [tilted, setTilted] = useState(editing);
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
  const changeGrid = (next: SeatGrid) => { remember(); setGrid(next); };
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
    const next = changeLane(grid, axis, axis === "row" ? row : col, remove);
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
    if (markAisles) changeGrid(assignSeat(grid, r, c, seat === null ? "" : null));
  };
  const rowLane = grid?.[row]?.every(cell => cell === null) ?? false;
  const colLane = grid?.every(line => line[col] === null) ?? false;

  return <section className={styles.page}>
    {error && <div role="alert">{t(`seating.${error}`)} <Button onClick={() => { select([0, 0]); reload(v => v + 1); }}>{t("seating.reload")}</Button></div>}
    {participantsStale && <p role="status">{t("seating.stale")}</p>}
    {!grid ? !error && <p role="status">{t("seating.loading")}</p> : <>
      <div className={styles.toolbar}>
        <div className={styles.views} role="group" aria-label={t("seating.view")}>
          <Button aria-pressed={!tilted} onClick={() => setTilted(false)}><Grid />{t("seating.plan")}</Button>
          <Button aria-pressed={tilted} onClick={() => setTilted(true)}><Cube />{t("seating.model")}</Button>
        </div>
        <Button kind="ghost" aria-pressed={fit} onClick={() => setFit(!fit)}>{fit ? t("seating.zoom") : t("seating.fit")}</Button>
        {editing && <div className={styles.actions}>
          <Button kind="ghost" aria-label={t("seating.undo")} title={t("seating.undo")} disabled={busy || !history.current.length} onClick={undo}><Undo /></Button>
          <Button disabled={busy || !ready || !waiting.length || !grid.flat().includes("")}
            onClick={() => changeGrid(fillVacancies(grid, [...byId.keys()]))}><Shuffle />{t("seating.auto")}</Button>
          <Button kind="primary" disabled={busy || saved?.grid === grid} onClick={() => void save().catch(() => {})}><Save />{t("seating.save")}</Button>
        </div>}
      </div>
      <div className={styles.workspace}>
        <ClassroomScene grid={grid} roster={byId} selected={[row, col]} editing={editing} tilted={tilted} fit={fit} busy={busy} onPick={pick}
          painting={editing && markAisles && !busy} onStrokeStart={remember} onPaint={(r, c, value) => {
            select([r, c]);
            setGrid(current => current && assignSeat(current, r, c, value));
          }} />
        <aside className={styles.panel}>
          {editing ? <>
            <section><h2>{t("seating.layout")}</h2>
              <div className={styles.dimensions}>
                <Select label={t("seating.rows")} value={String(grid.length)} options={dims} disabled={busy}
                  onChange={v => resize(Number(v), grid[0].length)} />
                <Select label={t("seating.columns")} value={String(grid[0].length)} options={dims} disabled={busy}
                  onChange={v => resize(grid.length, Number(v))} />
              </div>
              <div className={styles.modes}>
                <Button aria-pressed={!markAisles} onClick={() => setMarkAisles(false)}><Floorplan />{t("seating.pick")}</Button>
                <Button aria-pressed={markAisles} onClick={() => setMarkAisles(true)}><Road />{t("seating.markAisles")}</Button>
              </div>
              {markAisles && <p>{t("seating.brushHint")}</p>}
            </section>
            <section><h2>{t("seating.position", { seat: seatLabel(row, col) })}</h2>
              <Select label={t("seating.occupant")} disabled={busy} value={grid[row]?.[col] ?? "aisle"}
                options={[{ value: "aisle", label: t("seating.path") }, { value: "", label: t("seating.empty") },
                  ...participants.map(p => ({ value: String(p.userId), label: getParticipantDisplayName(p) }))]}
                onChange={value => changeGrid(assignSeat(grid, row, col, value === "aisle" ? null : value))} />
              <Button disabled={busy || (rowLane ? grid.length === 1 : grid.length >= 40)} onClick={() => setLane("row", rowLane)}>
                <RowInsert />{t(rowLane ? "seating.closeRow" : "seating.addRow")}</Button>
              <Button disabled={busy || (colLane ? grid[0].length === 1 : grid[0].length >= 40)} onClick={() => setLane("column", colLane)}>
                <ColumnInsert />{t(colLane ? "seating.closeColumn" : "seating.addColumn")}</Button>
            </section>
          </> : <section><h2>{t("seating.progress")}</h2>
            {participantsLoaded ? progressOrder.filter(key => counts.has(key)).map(key =>
              <div className={styles.count} key={key}><StatusIndicator {...roomTones[key]}>{t(`seating.states.${key}`)}</StatusIndicator><b>{counts.get(key)}</b></div>
            ) : <p>{t("seating.loading")}</p>}
          </section>}
          <section><h2>{t("seating.capacity")}</h2>
            <div className={styles.capacity}><strong>{grid.flat().filter(cell => cell !== null).length}</strong>{t("seating.seatUnit")}</div>
            {participantsLoaded && <p>{t("seating.waiting", { count: waiting.length })}</p>}
            {!editing && waiting.length > 0 && <details><summary>{t("seating.unassigned")}</summary>
              {waiting.map(id => { const p = byId.get(id)!; const state = roomState(p); return <Button key={id} kind="ghost" onClick={() => openStudent?.(id)}>
                {getParticipantDisplayName(p)} <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>
              </Button>; })}
            </details>}
          </section>
        </aside>
      </div>
    </>}
  </section>;
}
