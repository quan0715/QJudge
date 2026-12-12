import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import SeatMap, { SchoolDesk } from "../../../../components/SeatMap";
import { StatusIndicator } from "@/shared/ui/kit";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { seatArea, type Cell, type RoomTool } from "./seatGrid";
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
  tool: RoomTool;
  onPaint: (area: ReturnType<typeof seatArea>, tool: Exclude<RoomTool, "pick">) => void;
  onPick: (row: number, column: number) => void;
};

export default function ClassroomScene({ grid, roster, editing, fit, reverse, matches, onMove, busy, selected, tool, onPaint, onPick }: Props) {
  const { t } = useTranslation("contest");
  const painting = tool !== "pick";
  const [stroke, setStroke] = useState<{ pointer: number; start: Cell; end: Cell }>();
  const area = stroke && seatArea(stroke.start, stroke.end);
  useEffect(() => {
    if (!painting) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStroke(undefined);
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [painting]);
  // Drawing uses uniform tracks. Snap the gaps and out-of-bounds moves to the nearest cell.
  const locate = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(event.currentTarget).columnGap);
    const index = (position: number, size: number, count: number) => {
      const n = Math.floor((position + gap / 2) * count / (size + gap));
      return Math.max(0, Math.min(count - 1, reverse ? count - 1 - n : n));
    };
    return {
      row: index(event.clientY - rect.top, rect.height, grid.length),
      col: index(event.clientX - rect.left, rect.width, grid[0].length),
    };
  };
  let displaced = 0;
  if (area && tool === "aisle") {
    for (let r = area.top; r <= area.bottom; r++) {
      for (let c = area.left; c <= area.right; c++) if (grid[r][c]) displaced++;
    }
  }
  // Anchor the readout inward near the left and right edges, even in teacher view.
  const center = area ? (area.left + area.right + 1) / (2 * grid[0].length) : 0.5;
  const proportion = reverse ? 1 - center : center;
  const anchor = proportion < 0.25 ? 0 : proportion > 0.75 ? 100 : 50;
  const [dragged, setDragged] = useState("");
  const target = useRef<HTMLButtonElement>(null);
  const singleMatch = matches?.size === 1 ? matches.values().next().value : undefined;
  useEffect(() => {
    if (singleMatch) target.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [singleMatch, fit, reverse]);
  return <SeatMap grid={grid} reverse={reverse} zoom={!fit} painting={painting}
    matrixProps={{
      onPointerDown: event => {
        if (!painting || busy || event.button !== 0 || !event.isPrimary) return;
        const start = locate(event);
        event.currentTarget.setPointerCapture(event.pointerId);
        setStroke({ pointer: event.pointerId, start, end: start });
      },
      onPointerMove: event => {
        if (!stroke || stroke.pointer !== event.pointerId) return;
        const end = locate(event);
        if (end.row !== stroke.end.row || end.col !== stroke.end.col) setStroke({ ...stroke, end });
      },
      onPointerUp: event => {
        if (!stroke || stroke.pointer !== event.pointerId) return;
        if (tool !== "pick" && !busy) onPaint(seatArea(stroke.start, locate(event)), tool);
        setStroke(undefined);
      },
      onPointerCancel: event => {
        if (stroke?.pointer === event.pointerId) setStroke(undefined);
      },
      onLostPointerCapture: event => {
        if (stroke?.pointer === event.pointerId) setStroke(undefined);
      },
    }}>
      {grid.map((line, r) => line.map((seat, c) => {
        const inside = area && r >= area.top && r <= area.bottom && c >= area.left && c <= area.right;
        const showDesk = inside ? tool === "desks" : seat !== null;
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
          data-floor={!showDesk || undefined}
          data-vacant={!seat || undefined}
          data-alert={alert || undefined}
          data-muted={matches && (!seat || !matches.has(seat)) || undefined}
          data-painting={painting || undefined} data-drawing={Boolean(stroke) || undefined}
          data-selected={editing && !painting && r === selected[0] && c === selected[1] || undefined}
          aria-pressed={editing && !painting ? r === selected[0] && c === selected[1] : undefined}
          disabled={busy || (!editing && !person)} onClick={event => { if (!painting || event.detail === 0) onPick(r, c); }}>
          {showDesk && <SchoolDesk className={styles.desk}>
            <small>{id}</small>
            {seat ? <strong>{name}</strong> : <span className={styles.empty}>{t("seating.empty")}</span>}
            {state && <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>}
            {alert && <span className={styles.alert}><StatusIndicator tone="warning" iconOnly>{t("seating.alert")}</StatusIndicator></span>}
          </SchoolDesk>}
        </button>;
      }))}
      {area && <div className={styles.selection} style={{
        gridRow: `${area.top + 1} / ${area.bottom + 2}`,
        gridColumn: `${area.left + 1} / ${area.right + 2}`,
      }}>
        <span role="status" style={{ left: `${anchor}%`, transform: `translateX(-${anchor}%)` }}>
          {area.bottom - area.top + 1} × {area.right - area.left + 1}
          {displaced > 0 && ` · ${t("seating.displaced", { count: displaced })}`}
        </span>
      </div>}
    </SeatMap>;
}
