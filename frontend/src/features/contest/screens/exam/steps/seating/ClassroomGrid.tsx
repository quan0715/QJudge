import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { Add, Subtract } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import SeatMap, { DeskSymbol } from "../../../../components/SeatMap";
import { seatArea, type Brush, type Cell, type LaneAxis } from "./seatGrid";
import styles from "./ClassroomGrid.module.scss";

type Props = {
  grid: SeatGrid;
  fit: boolean;
  reverse: boolean;
  busy: boolean;
  tool?: Brush;
  children: ReactNode;
  onPaint: (area: ReturnType<typeof seatArea>) => void;
  onLane: (axis: LaneAxis, index: number, remove: boolean) => void;
};

export default function ClassroomGrid({ grid, fit, reverse, busy, tool, onPaint, onLane, children }: Props) {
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
  // Snap out-of-bounds moves to the nearest cell.
  const locate = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = (position: number, size: number, count: number) => {
      const n = Math.floor(position * count / size);
      return Math.max(0, Math.min(count - 1, reverse ? count - 1 - n : n));
    };
    return {
      row: index(event.clientY - rect.top, rect.height, grid.length),
      col: index(event.clientX - rect.left, rect.width, grid[0].length),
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

  const ruler = (axis: LaneAxis, index: number, remove: boolean) => {
    const vertical = axis === "column";
    const props = {
      className: styles.ruler,
      "data-axis": axis,
      "data-reverse": reverse,
      style: vertical ? { gridColumn: `${index + 1} / span 1` } : { gridRow: `${index + 1} / span 1` },
    };
    if (!tool) return <span key={axis + index} {...props} aria-hidden="true">{index + 1}</span>;
    const length = vertical ? grid[0].length : grid.length;
    const action = vertical
      ? remove ? "closeColumn" : reverse ? "addLeft" : "addColumn"
      : remove ? "closeRow" : reverse ? "addAbove" : "addRow";
    const label = `${index + 1} · ${t(`seating.${action}`)}`;
    return <button key={axis + index} type="button" {...props}
      aria-label={label} title={label} disabled={busy || (remove ? length === 1 : length === 40)}
      onPointerDown={event => event.stopPropagation()} onClick={() => onLane(axis, index, remove)}>
      <span>{index + 1}</span>{remove ? <Subtract /> : <Add />}
    </button>;
  };
  return <SeatMap grid={grid} reverse={reverse} zoom={!fit} painting={Boolean(tool)}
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
      {grid[0].map((_, c) => ruler("column", c, grid.every(line => line[c] === null)))}
      {grid.map((line, r) => ruler("row", r, line.every(cell => cell === null)))}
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
