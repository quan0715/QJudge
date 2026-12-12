import { seatTracks } from "@/features/contest/domain/seatTracks";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { DeskName, DeskSymbol } from "../../../../components/SeatMap";
import { StatusIndicator } from "@/shared/ui/kit";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { roomState, roomTones } from "./roomState";
import styles from "./ClassroomScene.module.scss";

type Props = {
  grid: SeatGrid;
  roster: Map<string, ContestParticipant>;
  editing: boolean;
  fit: boolean;
  reverse: boolean;
  matches: Set<string> | null;
  onMove: (id: string, row: number, col: number) => void;
  busy: boolean;
  selected: number[];
  onPick: (row: number, column: number) => void;
};

export default function ClassroomScene({ grid, roster, editing, fit, reverse, matches, onMove, busy, selected, onPick }: Props) {
  const { t } = useTranslation("contest");
  const [dragged, setDragged] = useState("");
  const target = useRef<HTMLButtonElement>(null);
  const { typeAt } = seatTracks(grid);
  const singleMatch = matches?.size === 1 ? matches.values().next().value : undefined;
  useEffect(() => {
    if (singleMatch) target.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [singleMatch, fit, reverse]);
  return <>
    {grid.map((line, r) => line.map((seat, c) => {
      const id = `${r + 1}-${c + 1}`;
      const person = seat ? roster.get(seat) : undefined;
      const name = person ? getParticipantDisplayName(person) : seat || t("seating.empty");
      const state = person && !editing ? roomState(person) : undefined;
      const alert = !editing && person && needsAttention(person);
      const label = [id, typeof seat === "string" ? name : t(`seating.${typeAt(r, c)}`), state && t(`seating.states.${state}`), alert && t("seating.alert")].filter(Boolean).join(" · ");
      return <button type="button" key={id} ref={seat === singleMatch ? target : undefined} className={styles.cell} id={`room-cell-${id}`} data-row={r} data-column={c} aria-label={label} title={editing ? undefined : label}
        data-seat-hint={editing && typeof seat === "string" ? name + " · " + t(seat ? "seating.moveSeat" : "seating.pickSeat") : undefined}
        draggable={editing && !busy && Boolean(person)}
        onDragStart={event => {
          if (!seat || !editing) return;
          event.dataTransfer.effectAllowed = "move";
          setDragged(seat);
        }}
        onDragEnd={() => setDragged("")}
        onDragOver={event => { if (dragged && typeof seat === "string") event.preventDefault(); }}
        onDrop={event => {
          if (!dragged || typeof seat !== "string" || busy) return;
          event.preventDefault();
          onMove(dragged, r, c);
          setDragged("");
        }}
        data-type={typeAt(r, c)}
        data-status-tone={state && roomTones[state].tone}
        data-alert={alert || undefined}
        data-muted={matches && (!seat || !matches.has(seat)) || undefined}
        data-selected={editing && typeof seat === "string" && r === selected[0] && c === selected[1] || undefined}
        aria-pressed={editing ? r === selected[0] && c === selected[1] : undefined}
        disabled={busy || typeof seat !== "string" || (!editing && !person)} onClick={() => onPick(r, c)}>
        {(typeof seat === "string" || seat === false) && <DeskSymbol blocked={seat === false} />}
        {!!seat && <DeskName name={name} />}
        {state && <span className={styles.progress} data-active={state === "in_progress" || undefined}
          style={state === "in_progress" ? { "--phase": `-${((r * 17 + c * 31) % 47) / 10}s` } as CSSProperties : undefined}>
          <StatusIndicator {...roomTones[state]} iconOnly>{t(`seating.states.${state}`)}</StatusIndicator>
        </span>}
        {alert && <span className={styles.alert}><StatusIndicator tone="warning" iconOnly>{t("seating.alert")}</StatusIndicator></span>}
      </button>;
    }))}
  </>;
}
