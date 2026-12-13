import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { axis, seatTracks } from "./seatTracks";

// Split only at track boundaries. Balance the last page rather than stranding one desk.
function ranges(aisles: boolean[], capacity: number) {
  const result: { start: number; end: number }[] = [];
  const units = aisles.map(aisle => aisle ? 0.5 : 1);
  let remaining = axis(aisles).total;
  let start = 0;
  while (start < units.length) {
    const target = remaining / Math.ceil(remaining / capacity);
    let used = 0;
    let end = start;
    while (end < units.length && used + units[end] <= capacity) {
      used += units[end++];
      if (used >= target) break;
    }
    result.push({ start, end });
    start = end;
    remaining -= used;
  }
  return result;
}

export function seatSlides(grid: SeatGrid, width: number, height: number) {
  if (!grid[0]?.length) return [];
  const room = seatTracks(grid);
  // Reserve both walls and the rulers from SeatMap. Keep names legible from the back.
  const rows = ranges(room.rows.aisles, Math.min(4, Math.max(1, Math.floor((height - 144) / 92))));
  const columns = ranges(room.columns.aisles, Math.min(12, Math.max(1, Math.floor((width - 56) / 92))));
  return rows.flatMap(row => columns.map(column => {
    const cells = grid.slice(row.start, row.end).map(line => line.slice(column.start, column.end));
    const tracks = {
      rows: axis(room.rows.aisles.slice(row.start, row.end)),
      columns: axis(room.columns.aisles.slice(column.start, column.end)),
      typeAt: (r: number, c: number) => room.typeAt(row.start + r, column.start + c),
    };
    return { row, column, cells, tracks };
  })).filter(page => page.cells.some(line => line.some(cell => typeof cell === "string")));
}
