import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SeatGrid, SeatPlan } from "@/core/entities/seatPlan.entity";
import { useContestAdmin } from "@/features/contest/contexts";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { getSeatPlan, saveSeatPlan } from "@/infrastructure/api/repositories";
import { Button, Select, StatusIndicator } from "@/shared/ui/kit";
import { useExamBeforeLeave, useOpenStudent } from "../../ExamWorkspaceSlots";
import { assignSeat, fillVacancies } from "./seatGrid";
import styles from "./SeatingWorkbench.module.scss";

export default function SeatingWorkbench({ contestId, editing }: { contestId: string; editing: boolean }) {
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale } = useContestAdmin();
  const openStudent = useOpenStudent();
  const [saved, setSaved] = useState<SeatPlan>();
  const [grid, setGrid] = useState<SeatGrid>();
  const [revision, reload] = useState(0);
  const [error, setError] = useState<"loadError" | "saveError" | "conflict" | "">("");
  const [markAisles, setMarkAisles] = useState(false);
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
  const resize = (rows: number, cols: number) => {
    if (!grid) return;
    setGrid(Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => grid[r]?.[c] === undefined ? "" : grid[r][c])));
    select([Math.min(row, rows - 1), Math.min(col, cols - 1)]);
  };

  return <section className={styles.page}>
    {error && <div role="alert">{t(`seating.${error}`)} <Button onClick={() => { select([0, 0]); reload(v => v + 1); }}>{t("seating.reload")}</Button></div>}
    {!grid ? !error && <p role="status">{t("seating.loading")}</p> : <>
      {editing && <div className={styles.tools}>
        <Select label={t("seating.rows")} value={String(grid.length)} options={dims} disabled={busy}
          onChange={v => resize(Number(v), grid[0].length)} />
        <Select label={t("seating.columns")} value={String(grid[0].length)} options={dims} disabled={busy}
          onChange={v => resize(grid.length, Number(v))} />
        <Button aria-pressed={markAisles} kind={markAisles ? "primary" : "secondary"} disabled={busy}
          onClick={() => setMarkAisles(!markAisles)}>{t("seating.markAisles")}</Button>
        <Button disabled={busy || !ready || !waiting.length || !grid.flat().includes("")}
          onClick={() => setGrid(fillVacancies(grid, [...byId.keys()]))}>{t("seating.auto")}</Button>
        <Button kind="primary" disabled={busy || saved?.grid === grid} onClick={() => void save().catch(() => {})}>{t("seating.save")}</Button>
      </div>}
      <div className={styles.front}>{t("seating.front")}</div>
      <div className={styles.scroll}>
        <div className={styles.grid} style={{ gridTemplateColumns: `repeat(${grid[0].length}, minmax(5.5rem, 1fr))` }}>
          {grid.map((line, r) => line.map((seat, c) => {
            const person = seat ? byId.get(seat) : undefined;
            const alert = person && needsAttention(person);
            const label = person ? getParticipantDisplayName(person) : seat ?? t("seating.aisle");
            return <Button key={seatLabel(r, c)} className={styles.seat} data-aisle={seat === null || undefined} data-alert={!editing && alert || undefined}
              disabled={busy || (!editing && !person)} aria-pressed={editing ? r === row && c === col : undefined}
              onClick={() => {
                if (!editing) { if (seat) openStudent?.(seat); return; }
                select([r, c]);
                if (markAisles) setGrid(assignSeat(grid, r, c, seat === null ? "" : null));
              }}>
              <small>{seatLabel(r, c)}</small><span>{label || t("seating.empty")}</span>
              {!editing && alert && <StatusIndicator tone="warning">{t("seating.alert")}</StatusIndicator>}
            </Button>;
          }))}
        </div>
      </div>
      {editing && <div className={styles.tools}>
        <Select label={t("seating.position", { seat: seatLabel(row, col) })}
          disabled={busy} value={grid[row]?.[col] ?? "aisle"}
          options={[{ value: "aisle", label: t("seating.aisle") }, { value: "", label: t("seating.empty") },
            ...participants.map(p => ({ value: String(p.userId), label: getParticipantDisplayName(p) }))]}
          onChange={value => setGrid(assignSeat(grid, row, col, value === "aisle" ? null : value))} />
        {ready && <span>{t("seating.waiting", { count: waiting.length })}</span>}
      </div>}
    </>}
  </section>;
}
