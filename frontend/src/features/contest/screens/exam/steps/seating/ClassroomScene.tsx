import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import SeatMap from "../../../../components/SeatMap";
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
  painting: boolean;
  onStrokeStart: () => void;
  onPaint: (row: number, column: number, value: null | "") => void;
  onPick: (row: number, column: number) => void;
};

export default function ClassroomScene({ grid, roster, editing, fit, reverse, matches, onMove, busy, selected, painting, onStrokeStart, onPaint, onPick }: Props) {
  const { t } = useTranslation("contest");
  const stroke = useRef<{ pointer: number; value: null | ""; last: string } | null>(null);
  const [dragged, setDragged] = useState("");
  const target = useRef<HTMLButtonElement>(null);
  const singleMatch = matches?.size === 1 ? matches.values().next().value : undefined;
  useEffect(() => {
    if (singleMatch) target.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [singleMatch, fit, reverse]);
  return <SeatMap grid={grid} reverse={reverse} zoom={!fit} painting={painting}
    matrixProps={{
      onPointerDown: event => {
          if (!painting || event.button !== 0 || !event.isPrimary) return;
          const cell = (event.target as Element).closest<HTMLButtonElement>("button[data-row]");
          if (!cell) return;
          const r = Number(cell.dataset.row), c = Number(cell.dataset.column);
          const value = grid[r][c] === null ? "" : null;
          stroke.current = { pointer: event.pointerId, last: cell.id, value };
          event.currentTarget.setPointerCapture(event.pointerId);
          onStrokeStart();
          onPaint(r, c, value);
      },
      onPointerMove: event => {
          const active = stroke.current;
          if (!active || active.pointer !== event.pointerId) return;
          const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>("button[data-row]");
          if (!cell || !event.currentTarget.contains(cell) || cell.id === active.last) return;
          active.last = cell.id;
          onPaint(Number(cell.dataset.row), Number(cell.dataset.column), active.value);
      },
      onLostPointerCapture: () => { stroke.current = null; },
    }}>
        {grid.map((line, r) => line.map((seat, c) => {
          const id = `${r + 1}-${c + 1}`;
          const person = seat ? roster.get(seat) : undefined;
          const name = person ? getParticipantDisplayName(person) : seat || t("seating.empty");
          const state = person && !editing ? roomState(person) : undefined;
          const alert = !editing && person && needsAttention(person);
          const label = [id, seat === null ? t("seating.path") : name, state && t(`seating.states.${state}`), alert && t("seating.alert")].filter(Boolean).join(" · ");
          return <button type="button" key={id} ref={seat === singleMatch ? target : undefined} className={styles.cell} id={`room-cell-${id}`} data-row={r} data-column={c} aria-label={label} title={label}
            draggable={editing && !painting && !busy && Boolean(person)}
            onDragStart={event => {
              if (!seat || !editing || painting) return;
              event.dataTransfer.effectAllowed = "move";
              setDragged(seat);
            }}
            onDragEnd={() => setDragged("")}
            onDragOver={event => { if (dragged && seat !== null) event.preventDefault(); }}
            onDrop={event => {
              if (!dragged || seat === null || busy) return;
              event.preventDefault();
              onMove(dragged, r, c);
              setDragged("");
            }}
            data-floor={seat === null || undefined}
            data-vacant={seat === "" || undefined}
            data-alert={alert || undefined}
            data-muted={matches && (!seat || !matches.has(seat)) || undefined}
            data-painting={painting || undefined} data-selected={editing && r === selected[0] && c === selected[1] || undefined}
            aria-pressed={editing ? r === selected[0] && c === selected[1] : undefined}
            disabled={busy || (!editing && !person)} onClick={event => { if (!painting || event.detail === 0) onPick(r, c); }}>
            {seat === null ? null : <>
              <span className={styles.desk}>
                <small>{id}</small>
                {seat ? <strong>{name}</strong> : <span className={styles.empty}>{t("seating.empty")}</span>}
                {state && <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>}
                {alert && <span className={styles.alert}><StatusIndicator tone="warning" iconOnly>{t("seating.alert")}</StatusIndicator></span>}
              </span>
            </>}
          </button>;
        }))}
    </SeatMap>;
}
