import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { Add, Subtract } from "@carbon/icons-react";
import { Button } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { seatTracks } from "../../../../domain/seatTracks";
import type { SeatDoors, SeatGrid } from "@/core/entities/seatPlan.entity";
import SeatMap, { DeskSymbol } from "../../../../components/SeatMap";
import { brushHints, seatArea, type Brush, type Cell, type LaneAxis, type LaneEdit } from "./seatGrid";
import styles from "./ClassroomGrid.module.scss";

type Props = {
  grid: SeatGrid;
  doors?: SeatDoors;
  fit: boolean;
  reverse: boolean;
  busy: boolean;
  tool?: Brush;
  children: ReactNode;
  onPaint: (area: ReturnType<typeof seatArea>, brush: Exclude<Brush, "aisle">) => void;
  onLane: (edit: LaneEdit) => void;
};

type Preview = { cell: Cell } | { lane: LaneEdit };
type Stroke = { pointer: number; start?: Cell };

export default function ClassroomGrid({ grid, doors, fit, reverse, busy, tool, onPaint, onLane, children }: Props) {
  const { t } = useTranslation("contest");
  const [stroke, setStroke] = useState<Stroke>();
  const [preview, setPreview] = useState<Preview>();
  const clear = () => { setStroke(undefined); setPreview(undefined); };
  useEffect(() => {
    if (!tool) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") clear();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [tool]);

  const tracks = seatTracks(grid);
  const rows = grid.length;
  const cols = grid[0].length;
  const length = (axis: LaneAxis) => axis === "row" ? rows : cols;
  const locate = (event: PointerEvent<HTMLDivElement>): Preview => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (tool === "aisle") {
      const row = tracks.rows.nearestEdge(y, reverse);
      const col = tracks.columns.nearestEdge(x, reverse);
      const horizontal = row.distance < col.distance;
      return { lane: { axis: horizontal ? "row" : "column", index: horizontal ? row.index : col.index, action: "aisle" } };
    }
    return { cell: { row: tracks.rows.indexAt(y, reverse), col: tracks.columns.indexAt(x, reverse) } };
  };
  const lane = preview && "lane" in preview ? preview.lane : undefined;
  const cell = preview && "cell" in preview ? preview.cell : undefined;
  const area = lane?.action === "remove"
    ? lane.axis === "row"
      ? { top: lane.index, bottom: lane.index, left: 0, right: cols - 1 }
      : { top: 0, bottom: rows - 1, left: lane.index, right: lane.index }
    : cell && seatArea(stroke?.start ?? cell, cell);
  let displaced = 0;
  if (stroke && area && tool !== "desks") {
    for (let r = area.top; r <= area.bottom; r++) {
      for (let c = area.left; c <= area.right; c++) if (grid[r]?.[c]) displaced++;
    }
  }
  const editable = area && tracks.rows.aisles.slice(area.top, area.bottom + 1).includes(false)
    && tracks.columns.aisles.slice(area.left, area.right + 1).includes(false);
  const center = area ? (area.left + area.right + 1) / (2 * cols) : 0.5;
  const proportion = reverse ? 1 - center : center;
  const anchor = proportion < 0.25 ? 0 : proportion > 0.75 ? 100 : 50;
  const applyLane = (edit: LaneEdit) => {
    clear();
    onLane(edit);
  };
  const laneAction = (edit: LaneEdit, label: string, edge = false) => {
    const { axis, action } = edit;
    const remove = action === "remove";
    const full = !remove && length(axis) >= 40;
    const disabled = busy || full || (remove && length(axis) === 1);
    const count = remove && !disabled
      ? (axis === "row" ? grid[edit.index] : grid.map(row => row[edit.index])).filter(Boolean).length : 0;
    const hint = full ? t(axis === "row" ? "seating.rowLimit" : "seating.columnLimit")
      : count ? `${label} · ${t("seating.displaced", { count })}` : label;
    const show = () => setPreview(disabled ? undefined : { lane: edit });
    return <Button kind="ghost" className={edge ? styles.edge : styles.action}
      data-edge={edge ? axis : undefined} data-reverse={reverse} data-action={action}
      aria-label={label} aria-disabled={disabled} aria-description={full || count ? hint : undefined}
      data-seat-hint={hint} onPointerEnter={show} onPointerLeave={clear}
      onFocus={event => { if (event.target.matches(":focus-visible")) show(); }}
      onBlur={clear} onClick={event => {
        if (event.detail > 0) event.currentTarget.blur();
        if (!disabled) applyLane(edit);
      }}>
      {remove ? <Subtract aria-hidden="true" /> : <Add aria-hidden="true" />}
    </Button>;
  };
  const ruler = (axis: LaneAxis, index: number, aisle: boolean) => {
    const row = axis === "row";
    const add = tool === "aisle"
      ? row ? reverse ? "addAbove" : "addRow" : reverse ? "addLeft" : "addColumn"
      : row ? reverse ? "insertAbove" : "insertRow" : reverse ? "insertLeft" : "insertColumn";
    const remove = aisle ? row ? "closeRow" : "closeColumn" : row ? "removeRow" : "removeColumn";
    return <span className={styles.ruler} data-direction={axis}>
      <button type="button" tabIndex={-1} className={styles.number}
        onClick={event => event.currentTarget.focus()}>{index + 1}</button>
      <span className={styles.actions}>
        {laneAction({ axis, index, action: "remove" }, `${index + 1} · ${t(`seating.${remove}`)}`)}
        {laneAction({ axis, index, action: tool === "aisle" ? "aisle" : "insert" }, `${index + 1} · ${t(`seating.${add}`)}`)}
      </span>
    </span>;
  };
  const edge = (axis: LaneAxis) => laneAction({ axis, index: reverse ? -1 : length(axis) - 1, action: "insert" },
    t(axis === "row" ? "seating.growRow" : "seating.growColumn"), true);
  const hint = tool && t(`seating.${brushHints[tool]}`);
  const occupiedHint = tool === "floor" || tool === "blocked"
    ? `${hint} · ${t("seating.displaced", { count: 1 })}` : hint;
  const overCell = (event: PointerEvent<HTMLDivElement>) =>
    event.target instanceof Element && event.target.closest("[data-type]");

  return <SeatMap grid={grid} tracks={tracks} doors={doors} reverse={reverse} zoom={!fit} renderRuler={tool ? ruler : undefined}
    matrixProps={tool ? {
      onPointerDown: event => {
        if (busy || event.button !== 0 || !event.isPrimary || !overCell(event)) return;
        const start = locate(event);
        event.currentTarget.setPointerCapture(event.pointerId);
        setStroke({ pointer: event.pointerId, start: "cell" in start ? start.cell : undefined });
        setPreview(start);
      },
      onPointerMove: event => {
        if (busy || !event.isPrimary || (stroke ? stroke.pointer !== event.pointerId : event.buttons)) return;
        if (!stroke && !overCell(event)) {
          if (cell || (lane && !(event.target as Element).closest("[data-action]"))) clear();
          return;
        }
        const next = locate(event);
        if ("cell" in next ? next.cell.row !== cell?.row || next.cell.col !== cell?.col
          : next.lane.axis !== lane?.axis || next.lane.index !== lane?.index) setPreview(next);
      },
      onPointerLeave: () => { if (!stroke) clear(); },
      onPointerUp: event => {
        if (stroke?.pointer !== event.pointerId) return;
        const end = locate(event);
        clear();
        if (busy) return;
        if ("lane" in end) onLane(end.lane);
        else if (tool !== "aisle" && stroke.start) onPaint(seatArea(stroke.start, end.cell), tool);
      },
      onPointerCancel: clear,
      onLostPointerCapture: event => { if (stroke?.pointer === event.pointerId) clear(); },
    } : undefined}>
      {tool ? grid.map((line, r) => line.map((seat, c) => {
        const inside = area && r >= area.top && r <= area.bottom && c >= area.left && c <= area.right;
        const type = tracks.typeAt(r, c);
        const passage = type === "aisle";
        const result = inside && !lane && !passage ? tool : type;
        const position = `${r + 1}-${c + 1}`;
        const point = { row: r, col: c };
        const help = passage && tool !== "aisle" ? t("seating.keepAisle") : seat ? occupiedHint : hint;
        return <button type="button" key={position} id={`room-cell-${position}`} className={styles.paint}
          data-type={type} data-seat-hint={help} aria-description={help} disabled={busy}
          aria-label={`${position} · ${t(`seating.${type}`)}`}
          onClick={event => {
            if (event.detail !== 0) return;
            if (tool === "aisle") applyLane({ axis: "column", index: c, action: "aisle" });
            else {
              clear();
              onPaint(seatArea(point, point), tool);
            }
          }}>
          {(result === "desks" || result === "blocked") && <DeskSymbol blocked={result === "blocked"} />}
        </button>;
      })) : children}
      {tool && <>{edge("column")}{edge("row")}</>}
      {lane && lane.action !== "remove" && <div className={styles.insert} data-axis={lane.axis}
        data-full={length(lane.axis) >= 40} style={lane.axis === "row"
          ? { gridRow: `${lane.index + 2} / auto` } : { gridColumn: `${lane.index + 2} / auto` }}>
        {length(lane.axis) >= 40 && <span role="status">{t(lane.axis === "row" ? "seating.rowLimit" : "seating.columnLimit")}</span>}
      </div>}
      {area && (lane || editable) &&
        <div className={styles.selection} data-remove={!!lane || tool === "floor"} style={{
          gridRow: `${area.top + 1} / ${area.bottom + 2}`,
          gridColumn: `${area.left + 1} / ${area.right + 2}`,
        }}>
          {stroke && <span role="status" style={{ left: `${anchor}%`, transform: `translateX(-${anchor}%)` }}>
            {area.bottom - area.top + 1} × {area.right - area.left + 1}
            {displaced > 0 && ` · ${t("seating.displaced", { count: displaced })}`}
          </span>}
        </div>}
    </SeatMap>;
}
