import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { seatTracks } from "../../../../domain/seatTracks";
import type { SeatDoors, SeatGrid } from "@/core/entities/seatPlan.entity";
import SeatMap, { DeskSymbol, type SeatMotion } from "../../../../components/SeatMap";
import { seatArea, type Brush, type Cell, type LaneAxis } from "./seatGrid";
import styles from "./ClassroomGrid.module.scss";

type Props = {
  grid: SeatGrid;
  doors?: SeatDoors;
  motion?: SeatMotion;
  fit: boolean;
  reverse: boolean;
  busy: boolean;
  tool?: Brush;
  children: ReactNode;
  onPaint: (area: ReturnType<typeof seatArea>) => void;
  onLane: (axis: LaneAxis, index: number, remove: boolean) => void;
};

export default function ClassroomGrid({ grid, doors, motion, fit, reverse, busy, tool, onPaint, onLane, children }: Props) {
  const { t } = useTranslation("contest");
  const [stroke, setStroke] = useState<{ pointer: number; start: Cell; end: Cell }>();
  const area = tool && stroke && seatArea(stroke.start, stroke.end);
  useEffect(() => {
    if (!tool) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStroke(undefined);
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [tool]);
  const tracks = seatTracks(grid);
  // Snap out-of-bounds moves to the nearest cell.
  const locate = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      row: tracks.rows.indexAt((event.clientY - rect.top) / rect.height, reverse),
      col: tracks.columns.indexAt((event.clientX - rect.left) / rect.width, reverse),
    };
  };
  let displaced = 0;
  if (area && tool !== "desks") {
    for (let r = area.top; r <= area.bottom; r++) {
      for (let c = area.left; c <= area.right; c++) if (grid[r][c]) displaced++;
    }
  }
  // Anchor the readout inward near the left and right edges, even in teacher view.
  const center = area ? (area.left + area.right + 1) / (2 * grid[0].length) : 0.5;
  const proportion = reverse ? 1 - center : center;
  const anchor = proportion < 0.25 ? 0 : proportion > 0.75 ? 100 : 50;

  return <SeatMap grid={grid} tracks={tracks} doors={doors} motion={motion} reverse={reverse} zoom={!fit} onLane={tool ? onLane : undefined} busy={busy}
    matrixProps={tool ? {
      onPointerDown: event => {
        if (busy || event.button !== 0 || !event.isPrimary) return;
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
        if (!busy) onPaint(seatArea(stroke.start, locate(event)));
        setStroke(undefined);
      },
      onPointerCancel: event => {
        if (stroke?.pointer === event.pointerId) setStroke(undefined);
      },
      onLostPointerCapture: event => {
        if (stroke?.pointer === event.pointerId) setStroke(undefined);
      },
    } : undefined}>
      {tool ? grid.map((line, r) => line.map((seat, c) => {
        const inside = area && r >= area.top && r <= area.bottom && c >= area.left && c <= area.right;
        const type = seat === null ? "aisle" : seat === false ? "blocked" : "desks";
        const preview = inside ? tool : type;
        const position = `${r + 1}-${c + 1}`;
        const cell = { row: r, col: c };
        return <button type="button" key={position} id={`room-cell-${position}`} className={styles.paint}
          data-type={preview} disabled={busy} aria-label={`${position} · ${t(`seating.${type}`)}`}
          onClick={event => { if (event.detail === 0) onPaint(seatArea(cell, cell)); }}>
          {preview !== "aisle" && <DeskSymbol blocked={preview === "blocked"} />}
        </button>;
      })) : children}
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
